"""Payment orchestration: Razorpay / Sandbox adapter, HMAC verification, settlement, refunds."""

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import sign_razorpay_order_payment, verify_razorpay_signature
from app.models.entities import (
    Agent,
    Category,
    Commission,
    CreatorEarning,
    CreatorProfile,
    EarningEntryType,
    EarningStatus,
    LedgerDirection,
    LedgerEntryType,
    Payment,
    PaymentStatus,
    PaymentType,
    Purchase,
    PurchaseStatus,
    PurchaseType,
    Refund,
    RefundStatus,
    Subscription,
    SubscriptionPlan,
    SubscriptionStatus,
    User,
)
from app.services.economics import (
    append_ledger_entry,
    calculate_split,
    generate_invoice_number,
    get_economic_settings,
    q2,
    resolve_commission_rate,
)

CREDIT_PACKS: dict[int, Decimal] = {
    100: Decimal("199.00"),
    500: Decimal("799.00"),
    1500: Decimal("1999.00"),
}


async def create_razorpay_order(amount_inr: Decimal, receipt: str) -> tuple[str, str]:
    """
    Creates an order on Razorpay API when configured, or returns a deterministic
    sandbox order ID mirroring Razorpay's order contract.
    """
    if (
        settings.payment_mode == "razorpay"
        and settings.razorpay_key_id
        and settings.razorpay_key_secret
    ):
        paise = int(q2(amount_inr) * 100)
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={"amount": paise, "currency": "INR", "receipt": receipt[:40]},
            )
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Payment gateway rejected order creation",
                )
            data = resp.json()
            return data["id"], "razorpay"
    return f"order_sbx_{secrets.token_hex(8)}", "razorpay_sandbox"


async def create_checkout_order(
    db: AsyncSession,
    *,
    user: User,
    agent_id: Optional[uuid.UUID],
    plan_type: str,
    credits_pack_size: Optional[int] = None,
    idempotency_key: Optional[str] = None,
) -> dict:
    # Idempotency guard
    if idempotency_key:
        existing = await db.execute(
            select(Payment).where(
                Payment.idempotency_key == idempotency_key,
                Payment.user_id == user.id,
            )
        )
        found = existing.scalar_one_or_none()
        if found:
            sbx_pid = f"pay_sbx_{secrets.token_hex(8)}" if found.provider == "razorpay_sandbox" else None
            sbx_sig = (
                sign_razorpay_order_payment(found.provider_order_id, sbx_pid)
                if sbx_pid
                else None
            )
            return {
                "payment_id": found.id,
                "provider": found.provider,
                "provider_order_id": found.provider_order_id,
                "amount_inr": q2(found.gross_amount_inr - found.tax_inr),
                "tax_inr": found.tax_inr,
                "gross_amount_inr": found.gross_amount_inr,
                "currency": found.currency,
                "key_id": settings.razorpay_key_id or "rzp_test_agenthub_sandbox",
                "sandbox_payment_id": sbx_pid,
                "sandbox_signature": sbx_sig,
                "description": found.metadata_json.get("description", "AgentHub checkout"),
            }

    econ = await get_economic_settings(db)
    agent: Optional[Agent] = None
    creator_id: Optional[uuid.UUID] = None
    metadata: dict = {"plan_type": plan_type}

    if plan_type == "credits_pack":
        pack = credits_pack_size or 100
        if pack not in CREDIT_PACKS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid credits pack size. Choose 100, 500, or 1500.",
            )
        base_amount = CREDIT_PACKS[pack]
        payment_type = PaymentType.CREDITS_PACK
        description = f"AgentHub {pack} Usage Credits Pack"
        metadata["credits_pack_size"] = pack
    else:
        if not agent_id:
            raise HTTPException(status_code=400, detail="agent_id is required for agent purchases")
        res = await db.execute(select(Agent).where(Agent.id == agent_id))
        agent = res.scalar_one_or_none()
        if not agent or agent.status != "approved":
            raise HTTPException(status_code=404, detail="Published agent not found")
        creator_id = agent.creator_id
        metadata["agent_name"] = agent.name

        if plan_type == "monthly":
            base_amount = q2(agent.monthly_price)
            payment_type = PaymentType.SUBSCRIPTION
            description = f"{agent.name} — Monthly Subscription"
        elif plan_type == "annual":
            base_amount = q2(agent.annual_price)
            payment_type = PaymentType.SUBSCRIPTION
            description = f"{agent.name} — Annual Subscription"
        elif plan_type == "one_time":
            base_amount = q2(agent.one_time_price)
            payment_type = PaymentType.ONE_TIME
            description = f"{agent.name} — One-Time License"
        elif plan_type == "pay_per_use":
            base_amount = q2(agent.pay_per_use_price)
            payment_type = PaymentType.PAY_PER_USE
            description = f"{agent.name} — Pay-Per-Use Bundle (10 runs)"
            if base_amount > 0:
                base_amount = q2(base_amount * 10)
            metadata["credits_granted"] = max(10, agent.credits_per_execution * 10)
        else:
            raise HTTPException(status_code=400, detail=f"Unsupported plan_type: {plan_type}")

        if base_amount <= Decimal("0.00"):
            raise HTTPException(
                status_code=400,
                detail="Selected plan is not priced for paid checkout (agent may be free or plan unavailable).",
            )

    metadata["description"] = description
    commission_rate = econ["default_commission_rate"]
    if agent:
        cat_res = await db.execute(select(Category).where(Category.id == agent.category_id))
        cat = cat_res.scalar_one_or_none()
        cr_res = await db.execute(select(CreatorProfile).where(CreatorProfile.id == agent.creator_id))
        cr = cr_res.scalar_one_or_none()
        commission_rate = await resolve_commission_rate(db, cr, cat)

    split = calculate_split(
        base_amount=base_amount,
        commission_rate=commission_rate,
        processing_fee_rate=econ["processing_fee_rate"],
        tax_rate=econ["tax_rate"],
    )

    order_id, provider = await create_razorpay_order(
        split["gross_amount_inr"], receipt=f"ah_{uuid.uuid4().hex[:12]}"
    )

    payment = Payment(
        user_id=user.id,
        agent_id=agent.id if agent else None,
        creator_id=creator_id,
        payment_type=payment_type,
        gross_amount_inr=split["gross_amount_inr"],
        processing_fee_inr=split["processing_fee_inr"],
        tax_inr=split["tax_inr"],
        net_amount_inr=split["net_amount_inr"],
        currency="INR",
        provider=provider,
        provider_order_id=order_id,
        status=PaymentStatus.CREATED,
        idempotency_key=idempotency_key,
        metadata_json={
            **metadata,
            "base_amount_inr": str(split["base_amount_inr"]),
            "commission_rate": str(split["commission_rate"]),
            "commission_amount_inr": str(split["commission_amount_inr"]),
            "creator_share_inr": str(split["creator_share_inr"]),
        },
    )
    db.add(payment)
    await db.flush()

    sbx_pid = f"pay_sbx_{secrets.token_hex(8)}" if provider == "razorpay_sandbox" else None
    sbx_sig = sign_razorpay_order_payment(order_id, sbx_pid) if sbx_pid else None

    return {
        "payment_id": payment.id,
        "provider": provider,
        "provider_order_id": order_id,
        "amount_inr": split["base_amount_inr"],
        "tax_inr": split["tax_inr"],
        "gross_amount_inr": split["gross_amount_inr"],
        "currency": "INR",
        "key_id": settings.razorpay_key_id or "rzp_test_agenthub_sandbox",
        "sandbox_payment_id": sbx_pid,
        "sandbox_signature": sbx_sig,
        "description": description,
    }


async def verify_and_settle_payment(
    db: AsyncSession,
    *,
    payment_id: uuid.UUID,
    user: User,
    provider_order_id: str,
    provider_payment_id: str,
    provider_signature: str,
) -> Payment:
    res = await db.execute(select(Payment).where(Payment.id == payment_id))
    payment = res.scalar_one_or_none()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if payment.user_id != user.id:
        raise HTTPException(status_code=403, detail="Cannot verify another user's payment")
    if payment.provider_order_id != provider_order_id:
        raise HTTPException(status_code=400, detail="Order ID mismatch")

    # Idempotent replay protection
    if payment.status == PaymentStatus.CAPTURED:
        return payment

    if not verify_razorpay_signature(provider_order_id, provider_payment_id, provider_signature):
        payment.status = PaymentStatus.FAILED
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment signature — verification rejected",
        )

    return await _capture_and_record_ledger(db, payment, user, provider_payment_id, provider_signature)


async def _capture_and_record_ledger(
    db: AsyncSession,
    payment: Payment,
    user: User,
    provider_payment_id: str,
    provider_signature: str,
) -> Payment:
    now = datetime.now(timezone.utc)
    tx_group = uuid.uuid4()
    meta = payment.metadata_json or {}
    base_amount = q2(meta.get("base_amount_inr", payment.gross_amount_inr - payment.tax_inr))
    plan_type = meta.get("plan_type", "monthly")

    payment.provider_payment_id = provider_payment_id
    payment.provider_signature = provider_signature
    payment.status = PaymentStatus.CAPTURED
    payment.invoice_number = payment.invoice_number or generate_invoice_number(payment.id.hex)

    # 1. Customer Payment ledger entry (credit to marketplace clearing)
    append_ledger_entry(
        db,
        transaction_group_id=tx_group,
        payment_id=payment.id,
        user_id=user.id,
        creator_id=payment.creator_id,
        agent_id=payment.agent_id,
        entry_type=LedgerEntryType.CUSTOMER_PAYMENT,
        direction=LedgerDirection.CREDIT,
        amount_inr=payment.gross_amount_inr,
        description=meta.get("description", "Customer payment captured"),
        reference_id=provider_payment_id,
    )

    # 2. Tax ledger entry
    if payment.tax_inr > 0:
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            user_id=user.id,
            entry_type=LedgerEntryType.TAX,
            direction=LedgerDirection.DEBIT,
            amount_inr=payment.tax_inr,
            description=f"GST on {payment.invoice_number}",
            reference_id=provider_payment_id,
        )

    # 3. Processing fee ledger entry
    if payment.processing_fee_inr > 0:
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            user_id=user.id,
            entry_type=LedgerEntryType.PROCESSING_FEE,
            direction=LedgerDirection.DEBIT,
            amount_inr=payment.processing_fee_inr,
            description=f"Gateway processing fee ({payment.provider})",
            reference_id=provider_payment_id,
        )

    # 4. Entitlements + Commission split
    if payment.payment_type == PaymentType.CREDITS_PACK:
        credits_to_add = int(meta.get("credits_pack_size", 100))
        user.credit_balance += credits_to_add
        db.add(
            Purchase(
                user_id=user.id,
                agent_id=None,
                purchase_type=PurchaseType.CREDITS_PACK,
                amount_inr=base_amount,
                credits_granted=credits_to_add,
                payment_id=payment.id,
                status=PurchaseStatus.ACTIVE,
            )
        )
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            user_id=user.id,
            entry_type=LedgerEntryType.MARKETPLACE_COMMISSION,
            direction=LedgerDirection.CREDIT,
            amount_inr=base_amount,
            description=f"Direct credits pack revenue ({credits_to_add} credits)",
            reference_id=provider_payment_id,
        )
    else:
        agent_res = await db.execute(select(Agent).where(Agent.id == payment.agent_id))
        agent = agent_res.scalar_one()

        commission_rate = Decimal(str(meta.get("commission_rate", "0.15")))
        commission_amount = q2(meta.get("commission_amount_inr", base_amount * commission_rate))
        creator_share = q2(meta.get("creator_share_inr", base_amount - commission_amount))

        db.add(
            Commission(
                payment_id=payment.id,
                agent_id=agent.id,
                creator_id=agent.creator_id,
                gross_amount_inr=base_amount,
                commission_rate=commission_rate,
                commission_amount_inr=commission_amount,
                creator_share_inr=creator_share,
                processing_fee_inr=payment.processing_fee_inr,
                tax_inr=payment.tax_inr,
                status="recorded",
            )
        )
        db.add(
            CreatorEarning(
                creator_id=agent.creator_id,
                payment_id=payment.id,
                entry_type=EarningEntryType.SALE_EARNING,
                amount_inr=creator_share,
                status=EarningStatus.ELIGIBLE,
                available_at=now,
                description=f"Sale earning ({int((1 - commission_rate) * 100)}%) — {agent.name}",
            )
        )
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            user_id=user.id,
            creator_id=agent.creator_id,
            agent_id=agent.id,
            entry_type=LedgerEntryType.CREATOR_EARNING,
            direction=LedgerDirection.DEBIT,
            amount_inr=creator_share,
            description=f"Creator share ({int((1 - commission_rate) * 100)}%) for {agent.name}",
            reference_id=provider_payment_id,
        )
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            user_id=user.id,
            creator_id=agent.creator_id,
            agent_id=agent.id,
            entry_type=LedgerEntryType.MARKETPLACE_COMMISSION,
            direction=LedgerDirection.CREDIT,
            amount_inr=commission_amount,
            description=f"Marketplace commission ({int(commission_rate * 100)}%) for {agent.name}",
            reference_id=provider_payment_id,
        )

        agent.total_sales += 1

        if payment.payment_type == PaymentType.SUBSCRIPTION:
            sub_plan = (
                SubscriptionPlan.ANNUAL if plan_type == "annual" else SubscriptionPlan.MONTHLY
            )
            days = 365 if sub_plan == SubscriptionPlan.ANNUAL else 30
            db.add(
                Subscription(
                    user_id=user.id,
                    agent_id=agent.id,
                    plan_type=sub_plan,
                    status=SubscriptionStatus.ACTIVE,
                    price_inr=base_amount,
                    current_period_start=now,
                    current_period_end=now + timedelta(days=days),
                    last_payment_id=payment.id,
                    provider_subscription_id=f"sub_{secrets.token_hex(6)}",
                )
            )
            agent.active_subscribers += 1
        elif payment.payment_type == PaymentType.ONE_TIME:
            db.add(
                Purchase(
                    user_id=user.id,
                    agent_id=agent.id,
                    purchase_type=PurchaseType.ONE_TIME,
                    amount_inr=base_amount,
                    credits_granted=0,
                    payment_id=payment.id,
                    status=PurchaseStatus.ACTIVE,
                )
            )
        elif payment.payment_type == PaymentType.PAY_PER_USE:
            credits_granted = int(meta.get("credits_granted", 10))
            user.credit_balance += credits_granted
            db.add(
                Purchase(
                    user_id=user.id,
                    agent_id=agent.id,
                    purchase_type=PurchaseType.PAY_PER_USE,
                    amount_inr=base_amount,
                    credits_granted=credits_granted,
                    payment_id=payment.id,
                    status=PurchaseStatus.ACTIVE,
                )
            )

    await db.flush()
    return payment


async def process_approved_refund(
    db: AsyncSession,
    *,
    refund: Refund,
    admin_user: User,
    admin_notes: Optional[str] = None,
) -> Refund:
    now = datetime.now(timezone.utc)
    tx_group = uuid.uuid4()

    pay_res = await db.execute(select(Payment).where(Payment.id == refund.payment_id))
    payment = pay_res.scalar_one()

    payment.status = PaymentStatus.REFUNDED
    refund.status = RefundStatus.PROCESSED
    refund.reviewed_by = admin_user.id
    refund.reviewed_at = now
    refund.admin_notes = admin_notes

    append_ledger_entry(
        db,
        transaction_group_id=tx_group,
        payment_id=payment.id,
        refund_id=refund.id,
        user_id=refund.user_id,
        creator_id=refund.creator_id,
        agent_id=refund.agent_id,
        entry_type=LedgerEntryType.REFUND,
        direction=LedgerDirection.DEBIT,
        amount_inr=refund.amount_inr,
        description=f"Refund processed for {payment.invoice_number or payment.provider_order_id}",
        reference_id=str(refund.id),
    )

    # Reverse commission & creator earning if present
    comm_res = await db.execute(select(Commission).where(Commission.payment_id == payment.id))
    comm = comm_res.scalar_one_or_none()
    if comm and comm.status != "reversed":
        comm.status = "reversed"
        db.add(
            CreatorEarning(
                creator_id=comm.creator_id,
                payment_id=payment.id,
                entry_type=EarningEntryType.REFUND_REVERSAL,
                amount_inr=-q2(comm.creator_share_inr),
                status=EarningStatus.ELIGIBLE,
                available_at=now,
                description=f"Refund reversal for payment {payment.invoice_number or payment.id.hex[:8]}",
            )
        )
        append_ledger_entry(
            db,
            transaction_group_id=tx_group,
            payment_id=payment.id,
            refund_id=refund.id,
            creator_id=comm.creator_id,
            agent_id=comm.agent_id,
            entry_type=LedgerEntryType.ADJUSTMENT,
            direction=LedgerDirection.CREDIT,
            amount_inr=comm.creator_share_inr,
            description="Creator earning reversal due to approved refund",
            reference_id=str(refund.id),
        )

    # Revoke active subscription or purchase linked to this payment
    sub_res = await db.execute(select(Subscription).where(Subscription.last_payment_id == payment.id))
    sub = sub_res.scalar_one_or_none()
    if sub and sub.status == SubscriptionStatus.ACTIVE:
        sub.status = SubscriptionStatus.CANCELED
        sub.canceled_at = now
        if refund.agent_id:
            ag_res = await db.execute(select(Agent).where(Agent.id == refund.agent_id))
            ag = ag_res.scalar_one_or_none()
            if ag and ag.active_subscribers > 0:
                ag.active_subscribers -= 1

    pur_res = await db.execute(select(Purchase).where(Purchase.payment_id == payment.id))
    for purchase in pur_res.scalars().all():
        purchase.status = PurchaseStatus.REFUNDED

    await db.flush()
    return refund
