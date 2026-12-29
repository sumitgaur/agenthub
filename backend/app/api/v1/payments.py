from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import get_current_user, log_audit_event
from app.core.security import verify_webhook_signature
from app.models.entities import (
    Agent,
    Payment,
    PaymentStatus,
    Purchase,
    Refund,
    RefundStatus,
    Subscription,
    SubscriptionStatus,
    User,
)
from app.schemas.schemas import (
    CheckoutOrderRequest,
    CheckoutOrderResponse,
    PaymentOut,
    PurchaseOut,
    RefundOut,
    RefundRequestIn,
    SubscriptionOut,
    VerifyPaymentRequest,
)
from app.services.payments import (
    CREDIT_PACKS,
    create_checkout_order,
    verify_and_settle_payment,
)

router = APIRouter(prefix="/payments", tags=["Payments, Subscriptions & Billing"])


@router.get("/credit-packs")
async def get_credit_packs():
    return [
        {
            "credits": credits,
            "price_inr": str(price),
            "per_credit_inr": f"{float(price) / credits:.2f}",
            "badge": "Best Value" if credits == 1500 else ("Popular" if credits == 500 else None),
        }
        for credits, price in CREDIT_PACKS.items()
    ]


@router.post("/orders", response_model=CheckoutOrderResponse)
async def create_order(
    payload: CheckoutOrderRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    data = await create_checkout_order(
        db,
        user=current_user,
        agent_id=payload.agent_id,
        plan_type=payload.plan_type,
        credits_pack_size=payload.credits_pack_size,
        idempotency_key=payload.idempotency_key,
    )
    await log_audit_event(
        db,
        action="payment.order_created",
        entity_type="payment",
        entity_id=str(data["payment_id"]),
        actor=current_user,
        details={"plan_type": payload.plan_type, "gross_inr": str(data["gross_amount_inr"])},
        request=request,
    )
    await db.commit()
    return CheckoutOrderResponse(**data)


@router.post("/verify", response_model=PaymentOut)
async def verify_payment(
    payload: VerifyPaymentRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    payment = await verify_and_settle_payment(
        db,
        payment_id=payload.payment_id,
        user=current_user,
        provider_order_id=payload.provider_order_id,
        provider_payment_id=payload.provider_payment_id,
        provider_signature=payload.provider_signature,
    )
    await log_audit_event(
        db,
        action="payment.verified",
        entity_type="payment",
        entity_id=str(payment.id),
        actor=current_user,
        details={
            "provider_payment_id": payment.provider_payment_id,
            "invoice_number": payment.invoice_number,
        },
        request=request,
    )
    await db.commit()
    await db.refresh(payment)
    return PaymentOut.model_validate(payment)


@router.post("/webhooks/razorpay")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(default=""),
    db: AsyncSession = Depends(get_db),
):
    body = await request.body()
    if not x_razorpay_signature or not verify_webhook_signature(body, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    payload = await request.json()
    event_name = payload.get("event", "unknown")
    await log_audit_event(
        db,
        action=f"webhook.razorpay.{event_name}",
        entity_type="webhook",
        details={"event": event_name},
        request=request,
    )
    await db.commit()
    return {"received": True, "event": event_name}


@router.get("/my-payments", response_model=list[PaymentOut])
async def list_my_payments(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Payment, Agent.name)
        .outerjoin(Agent, Agent.id == Payment.agent_id)
        .where(Payment.user_id == current_user.id)
        .order_by(desc(Payment.created_at))
    )
    return [
        PaymentOut(
            **PaymentOut.model_validate(p).model_dump(exclude={"agent_name"}),
            agent_name=name or (p.metadata_json or {}).get("description", "Credits Pack"),
        )
        for p, name in res.all()
    ]


@router.get("/my-subscriptions", response_model=list[SubscriptionOut])
async def list_my_subscriptions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Subscription)
        .options(selectinload(Subscription.agent))
        .where(Subscription.user_id == current_user.id)
        .order_by(desc(Subscription.created_at))
    )
    return [
        SubscriptionOut(
            id=s.id,
            user_id=s.user_id,
            agent_id=s.agent_id,
            plan_type=s.plan_type,
            status=s.status,
            price_inr=s.price_inr,
            current_period_start=s.current_period_start,
            current_period_end=s.current_period_end,
            cancel_at_period_end=s.cancel_at_period_end,
            canceled_at=s.canceled_at,
            created_at=s.created_at,
            agent_name=s.agent.name if s.agent else None,
            agent_slug=s.agent.slug if s.agent else None,
            agent_brand_color=s.agent.brand_color if s.agent else None,
        )
        for s in res.scalars().all()
    ]


@router.post("/subscriptions/{sub_id}/cancel", response_model=SubscriptionOut)
async def cancel_subscription(
    sub_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Subscription)
        .options(selectinload(Subscription.agent))
        .where(Subscription.id == sub_id)
    )
    sub = res.scalar_one_or_none()
    if not sub or sub.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Subscription not found")
    sub.cancel_at_period_end = True
    sub.canceled_at = datetime.now(timezone.utc)
    sub.status = SubscriptionStatus.CANCELED
    if sub.agent and sub.agent.active_subscribers > 0:
        sub.agent.active_subscribers -= 1
    await db.commit()
    await db.refresh(sub)
    return SubscriptionOut(
        id=sub.id,
        user_id=sub.user_id,
        agent_id=sub.agent_id,
        plan_type=sub.plan_type,
        status=sub.status,
        price_inr=sub.price_inr,
        current_period_start=sub.current_period_start,
        current_period_end=sub.current_period_end,
        cancel_at_period_end=sub.cancel_at_period_end,
        canceled_at=sub.canceled_at,
        created_at=sub.created_at,
        agent_name=sub.agent.name if sub.agent else None,
        agent_slug=sub.agent.slug if sub.agent else None,
        agent_brand_color=sub.agent.brand_color if sub.agent else None,
    )


@router.get("/my-purchases", response_model=list[PurchaseOut])
async def list_my_purchases(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Purchase)
        .options(selectinload(Purchase.agent))
        .where(Purchase.user_id == current_user.id)
        .order_by(desc(Purchase.created_at))
    )
    return [
        PurchaseOut(
            id=p.id,
            user_id=p.user_id,
            agent_id=p.agent_id,
            purchase_type=p.purchase_type,
            amount_inr=p.amount_inr,
            credits_granted=p.credits_granted,
            status=p.status,
            created_at=p.created_at,
            agent_name=p.agent.name if p.agent else "Usage Credits Pack",
            agent_slug=p.agent.slug if p.agent else None,
        )
        for p in res.scalars().all()
    ]


@router.post("/refunds", response_model=RefundOut, status_code=status.HTTP_201_CREATED)
async def request_refund(
    payload: RefundRequestIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    pay_res = await db.execute(select(Payment).where(Payment.id == payload.payment_id))
    payment = pay_res.scalar_one_or_none()
    if not payment or payment.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Payment not found")
    if payment.status != PaymentStatus.CAPTURED:
        raise HTTPException(status_code=400, detail="Only captured payments can be refunded")

    dup = await db.execute(
        select(Refund).where(
            Refund.payment_id == payment.id,
            Refund.status.in_([RefundStatus.REQUESTED, RefundStatus.APPROVED, RefundStatus.PROCESSED]),
        )
    )
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="A refund request already exists for this payment")

    refund = Refund(
        payment_id=payment.id,
        user_id=current_user.id,
        creator_id=payment.creator_id,
        agent_id=payment.agent_id,
        amount_inr=payment.gross_amount_inr,
        reason=payload.reason.strip(),
        status=RefundStatus.REQUESTED,
    )
    db.add(refund)
    await db.commit()
    await db.refresh(refund)
    return RefundOut.model_validate(refund)


@router.get("/my-refunds", response_model=list[RefundOut])
async def list_my_refunds(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Refund, Agent.name)
        .outerjoin(Agent, Agent.id == Refund.agent_id)
        .where(Refund.user_id == current_user.id)
        .order_by(desc(Refund.created_at))
    )
    return [
        RefundOut(
            **RefundOut.model_validate(r).model_dump(exclude={"agent_name", "user_email"}),
            agent_name=name or "Credits Pack",
            user_email=current_user.email,
        )
        for r, name in res.all()
    ]
