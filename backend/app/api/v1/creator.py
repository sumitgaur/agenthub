import re
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import log_audit_event, require_creator_or_admin
from app.core.security import mask_sensitive
from app.models.entities import (
    Agent,
    AgentStatus,
    AgentTool,
    AgentToolAssignment,
    AgentVersion,
    Category,
    CreatorEarning,
    CreatorProfile,
    KnowledgeSource,
    KYCStatus,
    Payout,
    PayoutStatus,
    Review,
    User,
    UserRole,
)
from app.schemas.schemas import (
    AgentCreateRequest,
    AgentToolOut,
    AgentUpdateRequest,
    AgentVersionOut,
    CategoryOut,
    CreatorAgentDetailOut,
    CreatorKYCSubmitRequest,
    CreatorProfileOut,
    CreatorProfileUpdateRequest,
    KnowledgeSourceIn,
    KnowledgeSourceOut,
    PayoutOut,
    PayoutRequestIn,
    ReviewOut,
)
from app.services.ai_engine import get_safety_notice
from app.services.economics import get_creator_balances, get_economic_settings, q2

router = APIRouter(prefix="/creator", tags=["Creator Studio & Publishing"])


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return base[:64] or "agent"


async def _get_creator_profile(db: AsyncSession, user: User) -> CreatorProfile:
    res = await db.execute(select(CreatorProfile).where(CreatorProfile.user_id == user.id))
    cp = res.scalar_one_or_none()
    if not cp:
        if user.role in (UserRole.CREATOR, UserRole.ADMIN):
            cp = CreatorProfile(
                user_id=user.id,
                display_name=user.full_name,
                headline="AI Agent Creator on AgentHub",
            )
            db.add(cp)
            await db.flush()
        else:
            raise HTTPException(status_code=403, detail="Creator profile required")
    return cp


def _serialize_creator_agent(agent: Agent) -> CreatorAgentDetailOut:
    return CreatorAgentDetailOut(
        id=agent.id,
        slug=agent.slug,
        name=agent.name,
        logo_url=agent.logo_url,
        brand_color=agent.brand_color,
        short_description=agent.short_description,
        detailed_description=agent.detailed_description,
        agent_type=agent.agent_type,
        model_provider=agent.model_provider,
        model_name=agent.model_name,
        system_instructions=agent.system_instructions,
        features_json=agent.features_json or [],
        integrations_json=agent.integrations_json or [],
        screenshots_json=agent.screenshots_json or [],
        usage_limitations=agent.usage_limitations,
        safety_disclaimer=agent.safety_disclaimer,
        external_api_endpoint=agent.external_api_endpoint,
        pricing_models_json=agent.pricing_models_json or [],
        monthly_price=agent.monthly_price,
        annual_price=agent.annual_price,
        one_time_price=agent.one_time_price,
        pay_per_use_price=agent.pay_per_use_price,
        credits_per_execution=agent.credits_per_execution,
        is_free=agent.is_free,
        trial_messages_limit=agent.trial_messages_limit,
        max_tokens_per_run=agent.max_tokens_per_run,
        daily_execution_limit=agent.daily_execution_limit,
        status=agent.status,
        rejection_reason=agent.rejection_reason,
        is_featured=agent.is_featured,
        views_count=agent.views_count,
        total_sales=agent.total_sales,
        active_subscribers=agent.active_subscribers,
        avg_rating=agent.avg_rating,
        review_count=agent.review_count,
        current_version=agent.current_version,
        approved_at=agent.approved_at,
        created_at=agent.created_at,
        category=CategoryOut(
            id=agent.category.id,
            name=agent.category.name,
            slug=agent.category.slug,
            description=agent.category.description,
            icon=agent.category.icon,
            sort_order=agent.category.sort_order,
            is_active=agent.category.is_active,
            default_commission_rate=agent.category.default_commission_rate,
        ),
        creator={
            "id": agent.creator.id,
            "display_name": agent.creator.display_name,
            "headline": agent.creator.headline,
            "kyc_status": agent.creator.kyc_status,
        },
        tools=[
            AgentToolOut.model_validate(ta.tool)
            for ta in agent.tool_assignments
            if ta.is_enabled and ta.tool
        ],
        tool_ids=[ta.tool_id for ta in agent.tool_assignments if ta.is_enabled],
        knowledge_sources=[KnowledgeSourceOut.model_validate(ks) for ks in agent.knowledge_sources],
        knowledge_sources_count=len(agent.knowledge_sources),
    )


@router.get("/dashboard")
async def get_creator_dashboard(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    balances = await get_creator_balances(db, cp.id)

    ag_res = await db.execute(
        select(Agent).where(Agent.creator_id == cp.id)
    )
    agents = ag_res.scalars().all()

    total_views = sum(a.views_count for a in agents)
    total_sales = sum(a.total_sales for a in agents)
    active_subscribers = sum(a.active_subscribers for a in agents)
    rated_agents = [a for a in agents if a.review_count > 0]
    avg_rating = (
        round(sum(float(a.avg_rating) for a in rated_agents) / len(rated_agents), 2)
        if rated_agents
        else 0.0
    )
    conversion_rate = round((total_sales / total_views) * 100, 2) if total_views > 0 else 0.0

    # Pending payout requests
    pp_res = await db.execute(
        select(func.coalesce(func.sum(Payout.amount_inr), 0)).where(
            Payout.creator_id == cp.id,
            Payout.status.in_([PayoutStatus.REQUESTED, PayoutStatus.PROCESSING]),
        )
    )
    pending_payouts = q2(pp_res.scalar_one() or 0)

    # 30-day earnings chart
    now = datetime.now(timezone.utc)
    start_date = now - timedelta(days=29)
    earnings_res = await db.execute(
        select(CreatorEarning).where(
            CreatorEarning.creator_id == cp.id,
            CreatorEarning.created_at >= start_date,
            CreatorEarning.entry_type == "sale_earning",
        )
    )
    buckets: dict[str, Decimal] = {
        (start_date + timedelta(days=i)).strftime("%b %d"): Decimal("0.00") for i in range(30)
    }
    for e in earnings_res.scalars().all():
        key = e.created_at.strftime("%b %d")
        if key in buckets:
            buckets[key] += q2(e.amount_inr)

    revenue_series = [{"date": d, "earnings_inr": float(v)} for d, v in buckets.items()]

    return {
        "profile": CreatorProfileOut.model_validate(cp),
        "metrics": {
            "total_earnings": float(balances["total_earnings"]),
            "monthly_revenue": float(balances["monthly_revenue"]),
            "eligible_balance": float(balances["eligible_balance"]),
            "total_paid_out": float(balances["total_paid_out"]),
            "pending_payouts": float(pending_payouts),
            "total_sales": total_sales,
            "active_subscribers": active_subscribers,
            "agent_views": total_views,
            "conversion_rate": conversion_rate,
            "avg_rating": avg_rating,
            "total_agents": len(agents),
            "approved_agents": sum(1 for a in agents if a.status == AgentStatus.APPROVED),
            "pending_agents": sum(1 for a in agents if a.status == AgentStatus.PENDING_REVIEW),
        },
        "revenue_series": revenue_series,
    }


@router.get("/profile", response_model=CreatorProfileOut)
async def get_profile(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    return CreatorProfileOut.model_validate(cp)


@router.patch("/profile", response_model=CreatorProfileOut)
async def update_profile(
    payload: CreatorProfileUpdateRequest,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    if payload.display_name is not None:
        cp.display_name = payload.display_name.strip()
    if payload.headline is not None:
        cp.headline = payload.headline.strip()
    if payload.bio is not None:
        cp.bio = payload.bio.strip()
    if payload.website is not None:
        cp.website = payload.website.strip()
    await db.commit()
    await db.refresh(cp)
    return CreatorProfileOut.model_validate(cp)


@router.post("/kyc", response_model=CreatorProfileOut)
async def submit_kyc(
    payload: CreatorKYCSubmitRequest,
    request: Request,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    cp.kyc_document_ref = mask_sensitive(payload.kyc_document_ref, 4)
    cp.bank_account_masked = mask_sensitive(payload.bank_account_number, 4)
    cp.ifsc_code = payload.ifsc_code.strip().upper()
    cp.upi_id = payload.upi_id.strip() if payload.upi_id else cp.upi_id
    cp.tax_id_masked = mask_sensitive(payload.tax_id, 4)
    cp.kyc_status = KYCStatus.PENDING
    await log_audit_event(
        db,
        action="creator.kyc_submitted",
        entity_type="creator_profile",
        entity_id=str(cp.id),
        actor=current_user,
        request=request,
    )
    await db.commit()
    await db.refresh(cp)
    return CreatorProfileOut.model_validate(cp)


@router.get("/agents", response_model=list[CreatorAgentDetailOut])
async def list_my_agents(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(
        select(Agent)
        .options(
            selectinload(Agent.category),
            selectinload(Agent.creator),
            selectinload(Agent.knowledge_sources),
            selectinload(Agent.tool_assignments).selectinload(AgentToolAssignment.tool),
        )
        .where(Agent.creator_id == cp.id)
        .order_by(desc(Agent.updated_at))
    )
    return [_serialize_creator_agent(a) for a in res.scalars().all()]


@router.get("/agents/{agent_id}", response_model=CreatorAgentDetailOut)
async def get_my_agent(
    agent_id: UUID,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(
        select(Agent)
        .options(
            selectinload(Agent.category),
            selectinload(Agent.creator),
            selectinload(Agent.knowledge_sources),
            selectinload(Agent.tool_assignments).selectinload(AgentToolAssignment.tool),
        )
        .where(Agent.id == agent_id)
    )
    agent = res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    if agent.creator_id != cp.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")
    return _serialize_creator_agent(agent)


@router.post("/agents", response_model=CreatorAgentDetailOut, status_code=status.HTTP_201_CREATED)
async def create_agent(
    payload: AgentCreateRequest,
    request: Request,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    cat_res = await db.execute(select(Category).where(Category.id == payload.category_id))
    cat = cat_res.scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=400, detail="Invalid category_id")

    slug = _slugify(payload.slug or payload.name)
    exists = await db.execute(select(Agent.id).where(Agent.slug == slug))
    if exists.scalar_one_or_none():
        slug = f"{slug}-{secrets.token_hex(2)}"

    agent = Agent(
        creator_id=cp.id,
        category_id=cat.id,
        name=payload.name.strip(),
        slug=slug,
        logo_url=payload.logo_url,
        brand_color=payload.brand_color,
        short_description=payload.short_description.strip(),
        detailed_description=payload.detailed_description.strip(),
        agent_type=payload.agent_type,
        model_provider=payload.model_provider,
        model_name=payload.model_name,
        system_instructions=payload.system_instructions.strip(),
        features_json=payload.features_json,
        integrations_json=payload.integrations_json,
        screenshots_json=payload.screenshots_json,
        usage_limitations=payload.usage_limitations,
        safety_disclaimer=payload.safety_disclaimer,
        external_api_endpoint=payload.external_api_endpoint,
        pricing_models_json=payload.pricing_models_json,
        monthly_price=Decimal("0.00") if payload.is_free else payload.monthly_price,
        annual_price=Decimal("0.00") if payload.is_free else payload.annual_price,
        one_time_price=Decimal("0.00") if payload.is_free else payload.one_time_price,
        pay_per_use_price=Decimal("0.00") if payload.is_free else payload.pay_per_use_price,
        credits_per_execution=0 if payload.is_free else payload.credits_per_execution,
        is_free=payload.is_free,
        trial_messages_limit=payload.trial_messages_limit,
        max_tokens_per_run=payload.max_tokens_per_run,
        daily_execution_limit=payload.daily_execution_limit,
        status=AgentStatus.DRAFT,
        current_version=1,
    )
    # Enforce default safety disclaimer on healthcare agents
    notice = get_safety_notice(agent, cat.slug)
    if notice and not agent.safety_disclaimer:
        agent.safety_disclaimer = notice

    db.add(agent)
    await db.flush()

    # Assign approved tools only
    if payload.tool_ids:
        tools_res = await db.execute(
            select(AgentTool).where(
                AgentTool.id.in_(payload.tool_ids), AgentTool.is_approved.is_(True)
            )
        )
        for tool in tools_res.scalars().all():
            db.add(AgentToolAssignment(agent_id=agent.id, tool_id=tool.id, is_enabled=True))

    db.add(
        AgentVersion(
            agent_id=agent.id,
            version_number=1,
            config_snapshot_json={
                "name": agent.name,
                "model_provider": agent.model_provider,
                "model_name": agent.model_name,
                "agent_type": agent.agent_type.value,
                "monthly_price": str(agent.monthly_price),
            },
            changelog=payload.changelog or "Initial draft",
            created_by=current_user.id,
        )
    )
    await log_audit_event(
        db,
        action="agent.created",
        entity_type="agent",
        entity_id=str(agent.id),
        actor=current_user,
        details={"name": agent.name, "slug": agent.slug},
        request=request,
    )
    await db.commit()
    return await get_my_agent(agent.id, current_user, db)


@router.patch("/agents/{agent_id}", response_model=CreatorAgentDetailOut)
async def update_agent(
    agent_id: UUID,
    payload: AgentUpdateRequest,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(
        select(Agent).options(selectinload(Agent.tool_assignments)).where(Agent.id == agent_id)
    )
    agent = res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    if agent.creator_id != cp.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")

    updates = payload.model_dump(exclude_unset=True, exclude={"tool_ids", "changelog"})
    for field, val in updates.items():
        setattr(agent, field, val)

    if payload.tool_ids is not None:
        for existing in list(agent.tool_assignments):
            await db.delete(existing)
        if payload.tool_ids:
            tools_res = await db.execute(
                select(AgentTool).where(
                    AgentTool.id.in_(payload.tool_ids), AgentTool.is_approved.is_(True)
                )
            )
            for tool in tools_res.scalars().all():
                db.add(AgentToolAssignment(agent_id=agent.id, tool_id=tool.id, is_enabled=True))

    agent.current_version += 1
    db.add(
        AgentVersion(
            agent_id=agent.id,
            version_number=agent.current_version,
            config_snapshot_json={
                "name": agent.name,
                "model_provider": agent.model_provider,
                "model_name": agent.model_name,
                "monthly_price": str(agent.monthly_price),
                "system_instructions_len": len(agent.system_instructions),
            },
            changelog=payload.changelog or f"Updated to v{agent.current_version}",
            created_by=current_user.id,
        )
    )
    await db.commit()
    return await get_my_agent(agent.id, current_user, db)


@router.post("/agents/{agent_id}/submit", response_model=CreatorAgentDetailOut)
async def submit_agent_for_review(
    agent_id: UUID,
    request: Request,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    if agent.creator_id != cp.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")

    agent.status = AgentStatus.PENDING_REVIEW
    agent.rejection_reason = None
    await log_audit_event(
        db,
        action="agent.submitted_for_review",
        entity_type="agent",
        entity_id=str(agent.id),
        actor=current_user,
        details={"name": agent.name},
        request=request,
    )
    await db.commit()
    return await get_my_agent(agent.id, current_user, db)


@router.get("/agents/{agent_id}/versions", response_model=list[AgentVersionOut])
async def list_agent_versions(
    agent_id: UUID,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    ag_res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = ag_res.scalar_one_or_none()
    if not agent or (agent.creator_id != cp.id and current_user.role != UserRole.ADMIN):
        raise HTTPException(status_code=404, detail="Agent not found")

    res = await db.execute(
        select(AgentVersion)
        .where(AgentVersion.agent_id == agent_id)
        .order_by(desc(AgentVersion.version_number))
    )
    return [AgentVersionOut.model_validate(v) for v in res.scalars().all()]


@router.post("/agents/{agent_id}/knowledge", response_model=KnowledgeSourceOut, status_code=201)
async def add_knowledge_source(
    agent_id: UUID,
    payload: KnowledgeSourceIn,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    ag_res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = ag_res.scalar_one_or_none()
    if not agent or (agent.creator_id != cp.id and current_user.role != UserRole.ADMIN):
        raise HTTPException(status_code=404, detail="Agent not found")

    ks = KnowledgeSource(
        agent_id=agent_id,
        title=payload.title.strip(),
        source_type=payload.source_type,
        content=payload.content.strip(),
        token_estimate=max(1, int(len(payload.content.split()) * 1.35)),
    )
    db.add(ks)
    await db.commit()
    await db.refresh(ks)
    return KnowledgeSourceOut.model_validate(ks)


@router.delete("/agents/{agent_id}/knowledge/{source_id}")
async def delete_knowledge_source(
    agent_id: UUID,
    source_id: UUID,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    ag_res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = ag_res.scalar_one_or_none()
    if not agent or (agent.creator_id != cp.id and current_user.role != UserRole.ADMIN):
        raise HTTPException(status_code=404, detail="Agent not found")

    ks_res = await db.execute(
        select(KnowledgeSource).where(
            KnowledgeSource.id == source_id, KnowledgeSource.agent_id == agent_id
        )
    )
    ks = ks_res.scalar_one_or_none()
    if not ks:
        raise HTTPException(status_code=404, detail="Knowledge source not found")
    await db.delete(ks)
    await db.commit()
    return {"deleted": True}


@router.get("/earnings")
async def get_my_earnings(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    balances = await get_creator_balances(db, cp.id)
    res = await db.execute(
        select(CreatorEarning)
        .where(CreatorEarning.creator_id == cp.id)
        .order_by(desc(CreatorEarning.created_at))
        .limit(100)
    )
    return {
        "balances": {k: float(v) for k, v in balances.items() if not k.startswith("_")},
        "entries": [
            {
                "id": str(e.id),
                "entry_type": e.entry_type.value,
                "amount_inr": float(e.amount_inr),
                "status": e.status.value,
                "description": e.description,
                "created_at": e.created_at.isoformat(),
            }
            for e in res.scalars().all()
        ],
    }


@router.get("/payouts", response_model=list[PayoutOut])
async def list_my_payouts(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(
        select(Payout)
        .where(Payout.creator_id == cp.id)
        .order_by(desc(Payout.created_at))
    )
    return [PayoutOut.model_validate(p) for p in res.scalars().all()]


@router.post("/payouts", response_model=PayoutOut, status_code=201)
async def request_payout(
    payload: PayoutRequestIn,
    request: Request,
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    if cp.kyc_status != KYCStatus.VERIFIED:
        raise HTTPException(
            status_code=400,
            detail="Identity verification (KYC) must be verified before requesting payouts.",
        )

    econ = await get_economic_settings(db)
    if q2(payload.amount_inr) < econ["min_payout_amount_inr"]:
        raise HTTPException(
            status_code=400,
            detail=f"Minimum payout amount is ₹{econ['min_payout_amount_inr']}.",
        )

    balances = await get_creator_balances(db, cp.id)
    if q2(payload.amount_inr) > balances["eligible_balance"]:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient eligible balance (₹{balances['eligible_balance']}).",
        )

    dest = cp.upi_id or f"Bank {cp.bank_account_masked or 'XXXX'} ({cp.ifsc_code or 'IFSC'})"
    payout = Payout(
        creator_id=cp.id,
        amount_inr=q2(payload.amount_inr),
        status=PayoutStatus.REQUESTED,
        destination_masked=dest,
        notes=payload.notes,
    )
    db.add(payout)
    await log_audit_event(
        db,
        action="creator.payout_requested",
        entity_type="payout",
        entity_id=str(payout.id),
        actor=current_user,
        details={"amount_inr": str(payout.amount_inr)},
        request=request,
    )
    await db.commit()
    await db.refresh(payout)
    return PayoutOut.model_validate(payout)


@router.get("/reviews", response_model=list[ReviewOut])
async def list_creator_reviews(
    current_user: User = Depends(require_creator_or_admin),
    db: AsyncSession = Depends(get_db),
):
    cp = await _get_creator_profile(db, current_user)
    res = await db.execute(
        select(Review)
        .join(Agent, Agent.id == Review.agent_id)
        .options(selectinload(Review.user), selectinload(Review.agent))
        .where(Agent.creator_id == cp.id)
        .order_by(desc(Review.created_at))
        .limit(100)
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
