import csv
import io
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import log_audit_event, require_admin
from app.models.entities import (
    Agent,
    AgentStatus,
    AuditLog,
    Category,
    Commission,
    CreatorEarning,
    CreatorProfile,
    EarningEntryType,
    EarningStatus,
    Execution,
    KYCStatus,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    Payment,
    PaymentStatus,
    Payout,
    PayoutStatus,
    PlatformSetting,
    Refund,
    RefundStatus,
    Review,
    Subscription,
    SubscriptionStatus,
    User,
    UserRole,
)
from app.schemas.schemas import (
    AdminAgentDecision,
    AdminPayoutDecision,
    AdminRefundDecision,
    AuditLogOut,
    CategoryCreateUpdate,
    CategoryOut,
    CommissionSettingsUpdate,
    LedgerEntryOut,
    PaymentOut,
    PayoutOut,
    RefundOut,
    ReviewOut,
    SubscriptionOut,
    UserOut,
)
from app.services.economics import append_ledger_entry, get_economic_settings, q2
from app.services.payments import process_approved_refund

router = APIRouter(prefix="/admin", tags=["Admin Console"])


@router.get("/overview")
async def admin_overview(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    total_creators = (await db.execute(select(func.count(CreatorProfile.id)))).scalar_one()
    total_agents = (await db.execute(select(func.count(Agent.id)))).scalar_one()
    approved_agents = (
        await db.execute(select(func.count(Agent.id)).where(Agent.status == AgentStatus.APPROVED))
    ).scalar_one()
    pending_agents = (
        await db.execute(select(func.count(Agent.id)).where(Agent.status == AgentStatus.PENDING_REVIEW))
    ).scalar_one()
    pending_refunds = (
        await db.execute(select(func.count(Refund.id)).where(Refund.status == RefundStatus.REQUESTED))
    ).scalar_one()
    pending_payouts = (
        await db.execute(select(func.count(Payout.id)).where(Payout.status == PayoutStatus.REQUESTED))
    ).scalar_one()
    pending_kyc = (
        await db.execute(
            select(func.count(CreatorProfile.id)).where(CreatorProfile.kyc_status == KYCStatus.PENDING)
        )
    ).scalar_one()
    active_subs = (
        await db.execute(
            select(func.count(Subscription.id)).where(Subscription.status == SubscriptionStatus.ACTIVE)
        )
    ).scalar_one()
    total_executions = (await db.execute(select(func.count(Execution.id)))).scalar_one()

    gmv = q2(
        (
            await db.execute(
                select(func.coalesce(func.sum(Payment.gross_amount_inr), 0)).where(
                    Payment.status.in_([PaymentStatus.CAPTURED, PaymentStatus.REFUNDED])
                )
            )
        ).scalar_one()
        or 0
    )
    commission_revenue = q2(
        (
            await db.execute(
                select(func.coalesce(func.sum(Commission.commission_amount_inr), 0)).where(
                    Commission.status == "recorded"
                )
            )
        ).scalar_one()
        or 0
    )
    creator_earnings = q2(
        (
            await db.execute(
                select(func.coalesce(func.sum(Commission.creator_share_inr), 0)).where(
                    Commission.status == "recorded"
                )
            )
        ).scalar_one()
        or 0
    )
    total_refunded = q2(
        (
            await db.execute(
                select(func.coalesce(func.sum(Refund.amount_inr), 0)).where(
                    Refund.status == RefundStatus.PROCESSED
                )
            )
        ).scalar_one()
        or 0
    )

    # 30-day GMV & Commission trend
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=29)
    payments_res = await db.execute(
        select(Payment).where(
            Payment.created_at >= start,
            Payment.status == PaymentStatus.CAPTURED,
        )
    )
    buckets = {
        (start + timedelta(days=i)).strftime("%b %d"): {"gmv": 0.0, "commission": 0.0}
        for i in range(30)
    }
    for p in payments_res.scalars().all():
        key = p.created_at.strftime("%b %d")
        if key in buckets:
            buckets[key]["gmv"] += float(p.gross_amount_inr)
            comm = (p.metadata_json or {}).get("commission_amount_inr")
            if comm:
                buckets[key]["commission"] += float(comm)

    # Category distribution
    cat_res = await db.execute(
        select(Category.name, func.count(Agent.id), func.coalesce(func.sum(Agent.total_sales), 0))
        .outerjoin(Agent, (Agent.category_id == Category.id) & (Agent.status == AgentStatus.APPROVED))
        .group_by(Category.id, Category.name)
        .order_by(desc(func.coalesce(func.sum(Agent.total_sales), 0)))
    )
    category_stats = [
        {"category": name, "agents": int(ac), "sales": int(sc)} for name, ac, sc in cat_res.all()
    ]

    econ = await get_economic_settings(db)

    return {
        "kpis": {
            "gmv_inr": float(gmv),
            "commission_revenue_inr": float(commission_revenue),
            "creator_earnings_inr": float(creator_earnings),
            "total_refunded_inr": float(total_refunded),
            "total_users": total_users,
            "total_creators": total_creators,
            "total_agents": total_agents,
            "approved_agents": approved_agents,
            "pending_agents": pending_agents,
            "active_subscriptions": active_subs,
            "total_executions": total_executions,
            "pending_refunds": pending_refunds,
            "pending_payouts": pending_payouts,
            "pending_kyc": pending_kyc,
        },
        "economics": {k: float(v) for k, v in econ.items()},
        "trend": [{"date": d, **v} for d, v in buckets.items()],
        "category_stats": category_stats,
    }


# ─── Agent Moderation ─────────────────────────────────────────────────────────


@router.get("/agents")
async def admin_list_agents(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    q = (
        select(Agent)
        .options(selectinload(Agent.category), selectinload(Agent.creator))
        .order_by(desc(Agent.updated_at))
    )
    if status_filter and status_filter != "all":
        q = q.where(Agent.status == status_filter)
    agents = (await db.execute(q)).scalars().all()
    return [
        {
            "id": str(a.id),
            "name": a.name,
            "slug": a.slug,
            "brand_color": a.brand_color,
            "category": a.category.name,
            "category_slug": a.category.slug,
            "creator_name": a.creator.display_name,
            "creator_kyc": a.creator.kyc_status.value,
            "agent_type": a.agent_type.value,
            "model_provider": a.model_provider,
            "model_name": a.model_name,
            "monthly_price": float(a.monthly_price),
            "is_free": a.is_free,
            "status": a.status.value,
            "is_featured": a.is_featured,
            "safety_disclaimer": a.safety_disclaimer,
            "system_instructions": a.system_instructions,
            "short_description": a.short_description,
            "rejection_reason": a.rejection_reason,
            "total_sales": a.total_sales,
            "avg_rating": float(a.avg_rating),
            "created_at": a.created_at.isoformat(),
        }
        for a in agents
    ]


@router.post("/agents/{agent_id}/decision")
async def moderate_agent(
    agent_id: UUID,
    payload: AdminAgentDecision,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    decision = payload.decision.lower()
    if decision == "approve":
        agent.status = AgentStatus.APPROVED
        agent.approved_at = datetime.now(timezone.utc)
        agent.approved_by = admin.id
        agent.rejection_reason = None
    elif decision == "reject":
        agent.status = AgentStatus.REJECTED
        agent.rejection_reason = payload.reason or "Did not meet marketplace quality or safety criteria."
    elif decision == "suspend":
        agent.status = AgentStatus.SUSPENDED
        agent.rejection_reason = payload.reason or "Suspended by administrator."
    elif decision == "feature":
        agent.is_featured = True
    elif decision == "unfeature":
        agent.is_featured = False
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported decision: {decision}")

    await log_audit_event(
        db,
        action=f"admin.agent.{decision}",
        entity_type="agent",
        entity_id=str(agent.id),
        actor=admin,
        severity="warning" if decision in ("reject", "suspend") else "info",
        details={"name": agent.name, "reason": payload.reason},
        request=request,
    )
    await db.commit()
    return {"id": str(agent.id), "status": agent.status.value, "is_featured": agent.is_featured}


# ─── Users & Creators ─────────────────────────────────────────────────────────


@router.get("/users", response_model=list[UserOut])
async def admin_list_users(
    role: Optional[str] = Query(default=None),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    q = select(User).order_by(desc(User.created_at)).limit(200)
    if role and role != "all":
        q = q.where(User.role == role)
    return [UserOut.model_validate(u) for u in (await db.execute(q)).scalars().all()]


@router.post("/users/{user_id}/toggle-active")
async def toggle_user_active(
    user_id: UUID,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot suspend your own admin account")
    user.is_active = not user.is_active
    await log_audit_event(
        db,
        action="admin.user.status_toggled",
        entity_type="user",
        entity_id=str(user.id),
        actor=admin,
        severity="warning",
        details={"is_active": user.is_active, "email": user.email},
        request=request,
    )
    await db.commit()
    return {"id": str(user.id), "is_active": user.is_active}


@router.get("/creators")
async def admin_list_creators(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(CreatorProfile)
        .options(selectinload(CreatorProfile.user))
        .order_by(desc(CreatorProfile.created_at))
    )
    creators = res.scalars().all()
    ag_counts_res = await db.execute(
        select(Agent.creator_id, func.count(Agent.id), func.coalesce(func.sum(Agent.total_sales), 0))
        .group_by(Agent.creator_id)
    )
    stats = {cid: (ac, sc) for cid, ac, sc in ag_counts_res.all()}
    return [
        {
            "id": str(cp.id),
            "user_id": str(cp.user_id),
            "email": cp.user.email if cp.user else "",
            "display_name": cp.display_name,
            "headline": cp.headline,
            "kyc_status": cp.kyc_status.value,
            "bank_account_masked": cp.bank_account_masked,
            "ifsc_code": cp.ifsc_code,
            "upi_id": cp.upi_id,
            "tax_id_masked": cp.tax_id_masked,
            "commission_rate_override": float(cp.commission_rate_override) if cp.commission_rate_override is not None else None,
            "agents_count": stats.get(cp.id, (0, 0))[0],
            "total_sales": stats.get(cp.id, (0, 0))[1],
            "created_at": cp.created_at.isoformat(),
        }
        for cp in creators
    ]


@router.post("/creators/{creator_id}/kyc")
async def review_creator_kyc(
    creator_id: UUID,
    decision: str = Query(..., description="verify|reject"),
    request: Request = None,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(CreatorProfile).where(CreatorProfile.id == creator_id))
    cp = res.scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Creator not found")
    if decision == "verify":
        cp.kyc_status = KYCStatus.VERIFIED
    elif decision == "reject":
        cp.kyc_status = KYCStatus.REJECTED
    else:
        raise HTTPException(status_code=400, detail="Use verify or reject")
    await log_audit_event(
        db,
        action=f"admin.creator_kyc.{decision}",
        entity_type="creator_profile",
        entity_id=str(cp.id),
        actor=admin,
        request=request,
    )
    await db.commit()
    return {"id": str(cp.id), "kyc_status": cp.kyc_status.value}


# ─── Categories ───────────────────────────────────────────────────────────────


@router.post("/categories", response_model=CategoryOut, status_code=201)
async def create_category(
    payload: CategoryCreateUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    cat = Category(**payload.model_dump())
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return CategoryOut.model_validate(cat)


@router.patch("/categories/{cat_id}", response_model=CategoryOut)
async def update_category(
    cat_id: UUID,
    payload: CategoryCreateUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Category).where(Category.id == cat_id))
    cat = res.scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    for k, v in payload.model_dump().items():
        setattr(cat, k, v)
    await db.commit()
    await db.refresh(cat)
    return CategoryOut.model_validate(cat)


# ─── Economics & Commission Configuration ─────────────────────────────────────


@router.get("/settings/economics")
async def get_admin_economics(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    econ = await get_economic_settings(db)
    return {k: float(v) for k, v in econ.items()}


@router.put("/settings/economics")
async def update_admin_economics(
    payload: CommissionSettingsUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    current = await get_economic_settings(db)
    updated = {
        "default_commission_rate": str(payload.default_commission_rate),
        "processing_fee_rate": str(payload.processing_fee_rate if payload.processing_fee_rate is not None else current["processing_fee_rate"]),
        "tax_rate": str(payload.tax_rate if payload.tax_rate is not None else current["tax_rate"]),
        "min_payout_amount_inr": str(payload.min_payout_amount_inr if payload.min_payout_amount_inr is not None else current["min_payout_amount_inr"]),
    }
    res = await db.execute(select(PlatformSetting).where(PlatformSetting.key == "economics"))
    row = res.scalar_one_or_none()
    if row:
        row.value_json = updated
        row.updated_by = admin.id
    else:
        db.add(PlatformSetting(key="economics", value_json=updated, updated_by=admin.id))
    await log_audit_event(
        db,
        action="admin.economics_updated",
        entity_type="platform_setting",
        entity_id="economics",
        actor=admin,
        severity="warning",
        details=updated,
        request=request,
    )
    await db.commit()
    return {k: float(v) for k, v in updated.items()}


# ─── Payments, Ledger, Subscriptions, Payouts, Refunds ────────────────────────


@router.get("/payments", response_model=list[PaymentOut])
async def admin_list_payments(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Payment, Agent.name)
        .outerjoin(Agent, Agent.id == Payment.agent_id)
        .order_by(desc(Payment.created_at))
        .limit(200)
    )
    return [
        PaymentOut(
            **PaymentOut.model_validate(p).model_dump(exclude={"agent_name"}),
            agent_name=name or (p.metadata_json or {}).get("description", "Credits Pack"),
        )
        for p, name in res.all()
    ]


@router.get("/ledger", response_model=list[LedgerEntryOut])
async def admin_list_ledger(
    entry_type: Optional[str] = Query(default=None),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    q = select(LedgerEntry).order_by(desc(LedgerEntry.created_at)).limit(300)
    if entry_type and entry_type != "all":
        q = q.where(LedgerEntry.entry_type == entry_type)
    return [LedgerEntryOut.model_validate(e) for e in (await db.execute(q)).scalars().all()]


@router.get("/ledger/export")
async def export_ledger_csv(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(LedgerEntry).order_by(desc(LedgerEntry.created_at)).limit(2000))
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "Group ID", "Entry Type", "Direction", "Amount INR", "Currency", "Description", "Reference", "Created At"])
    for e in res.scalars().all():
        writer.writerow([
            str(e.id),
            str(e.transaction_group_id),
            e.entry_type.value,
            e.direction.value,
            str(e.amount_inr),
            e.currency,
            e.description,
            e.reference_id or "",
            e.created_at.isoformat(),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=agenthub_ledger.csv"},
    )


@router.get("/subscriptions", response_model=list[SubscriptionOut])
async def admin_list_subscriptions(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Subscription)
        .options(selectinload(Subscription.agent))
        .order_by(desc(Subscription.created_at))
        .limit(200)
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


@router.get("/payouts", response_model=list[PayoutOut])
async def admin_list_payouts(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Payout).order_by(desc(Payout.created_at)).limit(200))
    return [PayoutOut.model_validate(p) for p in res.scalars().all()]


@router.post("/payouts/{payout_id}/decision", response_model=PayoutOut)
async def decide_payout(
    payout_id: UUID,
    payload: AdminPayoutDecision,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Payout).where(Payout.id == payout_id))
    payout = res.scalar_one_or_none()
    if not payout:
        raise HTTPException(status_code=404, detail="Payout not found")
    if payout.status not in (PayoutStatus.REQUESTED, PayoutStatus.PROCESSING):
        raise HTTPException(status_code=400, detail="Payout already finalized")

    now = datetime.now(timezone.utc)
    if payload.decision == "complete":
        payout.status = PayoutStatus.COMPLETED
        payout.processed_by = admin.id
        payout.processed_at = now
        payout.provider_payout_id = f"pout_sbx_{uuid.uuid4().hex[:10]}"
        payout.notes = payload.notes
        db.add(
            CreatorEarning(
                creator_id=payout.creator_id,
                entry_type=EarningEntryType.PAYOUT_DEBIT,
                amount_inr=-q2(payout.amount_inr),
                status=EarningStatus.PAID,
                available_at=now,
                description=f"Settlement payout {payout.provider_payout_id} to {payout.destination_masked}",
            )
        )
        append_ledger_entry(
            db,
            transaction_group_id=uuid.uuid4(),
            payout_id=payout.id,
            creator_id=payout.creator_id,
            entry_type=LedgerEntryType.PAYOUT,
            direction=LedgerDirection.DEBIT,
            amount_inr=payout.amount_inr,
            description=f"Creator payout settled to {payout.destination_masked}",
            reference_id=payout.provider_payout_id,
        )
    elif payload.decision == "reject":
        payout.status = PayoutStatus.REJECTED
        payout.processed_by = admin.id
        payout.processed_at = now
        payout.notes = payload.notes
    else:
        raise HTTPException(status_code=400, detail="Use complete or reject")

    await log_audit_event(
        db,
        action=f"admin.payout.{payload.decision}",
        entity_type="payout",
        entity_id=str(payout.id),
        actor=admin,
        details={"amount_inr": str(payout.amount_inr)},
        request=request,
    )
    await db.commit()
    await db.refresh(payout)
    return PayoutOut.model_validate(payout)


@router.get("/refunds", response_model=list[RefundOut])
async def admin_list_refunds(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Refund, Agent.name, User.email)
        .outerjoin(Agent, Agent.id == Refund.agent_id)
        .outerjoin(User, User.id == Refund.user_id)
        .order_by(desc(Refund.created_at))
        .limit(200)
    )
    return [
        RefundOut(
            **RefundOut.model_validate(r).model_dump(exclude={"agent_name", "user_email"}),
            agent_name=name or "Credits Pack",
            user_email=email,
        )
        for r, name, email in res.all()
    ]


@router.post("/refunds/{refund_id}/decision", response_model=RefundOut)
async def decide_refund(
    refund_id: UUID,
    payload: AdminRefundDecision,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Refund).where(Refund.id == refund_id))
    refund = res.scalar_one_or_none()
    if not refund:
        raise HTTPException(status_code=404, detail="Refund request not found")
    if refund.status != RefundStatus.REQUESTED:
        raise HTTPException(status_code=400, detail="Refund already reviewed")

    if payload.decision == "approve":
        await process_approved_refund(db, refund=refund, admin_user=admin, admin_notes=payload.admin_notes)
    elif payload.decision == "reject":
        refund.status = RefundStatus.REJECTED
        refund.reviewed_by = admin.id
        refund.reviewed_at = datetime.now(timezone.utc)
        refund.admin_notes = payload.admin_notes
    else:
        raise HTTPException(status_code=400, detail="Use approve or reject")

    await log_audit_event(
        db,
        action=f"admin.refund.{payload.decision}",
        entity_type="refund",
        entity_id=str(refund.id),
        actor=admin,
        severity="warning",
        details={"amount_inr": str(refund.amount_inr)},
        request=request,
    )
    await db.commit()
    await db.refresh(refund)
    return RefundOut.model_validate(refund)


# ─── Reviews Moderation & Security Audit Logs ─────────────────────────────────


@router.get("/reviews", response_model=list[ReviewOut])
async def admin_list_reviews(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Review)
        .options(selectinload(Review.user), selectinload(Review.agent))
        .order_by(desc(Review.created_at))
        .limit(200)
    )
    return [
        ReviewOut(
            id=r.id,
            agent_id=r.agent_id,
            user_id=r.user_id,
            rating=r.rating,
            title=r.title,
            comment=r.comment,
            is_verified_purchase=r.is_verified_purchase,
            is_hidden=r.is_hidden,
            created_at=r.created_at,
            reviewer_name=r.user.full_name if r.user else "User",
            agent_name=r.agent.name if r.agent else None,
        )
        for r in res.scalars().all()
    ]


@router.post("/reviews/{review_id}/toggle-hidden")
async def toggle_review_visibility(
    review_id: UUID,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Review).where(Review.id == review_id))
    review = res.scalar_one_or_none()
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    review.is_hidden = not review.is_hidden
    await db.flush()

    agg = await db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.agent_id == review.agent_id, Review.is_hidden.is_(False)
        )
    )
    avg_val, cnt_val = agg.one()
    ag_res = await db.execute(select(Agent).where(Agent.id == review.agent_id))
    ag = ag_res.scalar_one_or_none()
    if ag:
        ag.avg_rating = Decimal(str(round(float(avg_val or 0), 2)))
        ag.review_count = int(cnt_val or 0)
    await db.commit()
    return {"id": str(review.id), "is_hidden": review.is_hidden}


@router.get("/audit-logs", response_model=list[AuditLogOut])
async def list_audit_logs(
    severity: Optional[str] = Query(default=None),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    q = select(AuditLog).order_by(desc(AuditLog.created_at)).limit(250)
    if severity and severity != "all":
        q = q.where(AuditLog.severity == severity)
    return [AuditLogOut.model_validate(a) for a in (await db.execute(q)).scalars().all()]
