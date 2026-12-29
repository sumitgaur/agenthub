import math
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional
from app.models.entities import (
    Agent,
    AgentStatus,
    AgentTool,
    AgentToolAssignment,
    Category,
    CreatorProfile,
    KnowledgeSource,
    Purchase,
    PurchaseStatus,
    Review,
    SavedAgent,
    Subscription,
    SubscriptionStatus,
    User,
    UserRole,
)
from app.schemas.schemas import (
    AgentCardOut,
    AgentDetailOut,
    AgentToolOut,
    CategoryOut,
    PaginatedAgentsOut,
    ReviewCreateRequest,
    ReviewOut,
)
from app.services.ai_engine import get_safety_notice

router = APIRouter(prefix="/marketplace", tags=["Marketplace Discovery"])


def _serialize_agent_card(agent: Agent) -> AgentCardOut:
    return AgentCardOut(
        id=agent.id,
        slug=agent.slug,
        name=agent.name,
        logo_url=agent.logo_url,
        brand_color=agent.brand_color,
        short_description=agent.short_description,
        agent_type=agent.agent_type,
        model_provider=agent.model_provider,
        model_name=agent.model_name,
        pricing_models_json=agent.pricing_models_json or [],
        monthly_price=agent.monthly_price,
        annual_price=agent.annual_price,
        one_time_price=agent.one_time_price,
        pay_per_use_price=agent.pay_per_use_price,
        credits_per_execution=agent.credits_per_execution,
        is_free=agent.is_free,
        trial_messages_limit=agent.trial_messages_limit,
        status=agent.status,
        is_featured=agent.is_featured,
        views_count=agent.views_count,
        total_sales=agent.total_sales,
        active_subscribers=agent.active_subscribers,
        avg_rating=agent.avg_rating,
        review_count=agent.review_count,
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
        created_at=agent.created_at,
    )


async def _user_has_agent_access(db: AsyncSession, user: Optional[User], agent: Agent) -> tuple[bool, Optional[str]]:
    if agent.is_free:
        return True, "free"
    if not user:
        return False, None
    if user.role == UserRole.ADMIN:
        return True, "admin"
    if agent.creator.user_id == user.id:
        return True, "creator"

    now = datetime.now(timezone.utc)
    sub_res = await db.execute(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.agent_id == agent.id,
            Subscription.status == SubscriptionStatus.ACTIVE,
        )
    )
    sub = sub_res.scalar_one_or_none()
    if sub:
        end = sub.current_period_end if sub.current_period_end.tzinfo else sub.current_period_end.replace(tzinfo=timezone.utc)
        if end >= now:
            return True, f"subscription_{sub.plan_type.value}"

    pur_res = await db.execute(
        select(Purchase).where(
            Purchase.user_id == user.id,
            Purchase.agent_id == agent.id,
            Purchase.status == PurchaseStatus.ACTIVE,
        )
    )
    pur = pur_res.scalars().first()
    if pur:
        return True, pur.purchase_type.value

    if "credit" in (agent.pricing_models_json or []) and user.credit_balance >= agent.credits_per_execution:
        return True, "credits"

    return False, None


@router.get("/categories", response_model=list[CategoryOut])
async def list_categories(db: AsyncSession = Depends(get_db)):
    cats_res = await db.execute(
        select(Category).where(Category.is_active.is_(True)).order_by(Category.sort_order, Category.name)
    )
    categories = cats_res.scalars().all()

    counts_res = await db.execute(
        select(Agent.category_id, func.count(Agent.id))
        .where(Agent.status == AgentStatus.APPROVED)
        .group_by(Agent.category_id)
    )
    counts = dict(counts_res.all())

    return [
        CategoryOut(
            id=c.id,
            name=c.name,
            slug=c.slug,
            description=c.description,
            icon=c.icon,
            sort_order=c.sort_order,
            is_active=c.is_active,
            default_commission_rate=c.default_commission_rate,
            agent_count=counts.get(c.id, 0),
        )
        for c in categories
    ]


@router.get("/tools", response_model=list[AgentToolOut])
async def list_approved_tools(db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(AgentTool).where(AgentTool.is_approved.is_(True)).order_by(AgentTool.name)
    )
    return [AgentToolOut.model_validate(t) for t in res.scalars().all()]


@router.get("/home")
async def get_homepage_data(db: AsyncSession = Depends(get_db)):
    base_q = (
        select(Agent)
        .options(selectinload(Agent.category), selectinload(Agent.creator))
        .where(Agent.status == AgentStatus.APPROVED)
    )

    featured = (await db.execute(base_q.where(Agent.is_featured.is_(True)).order_by(desc(Agent.total_sales)).limit(6))).scalars().all()
    trending = (await db.execute(base_q.order_by(desc(Agent.views_count), desc(Agent.total_sales)).limit(6))).scalars().all()
    recent = (await db.execute(base_q.order_by(desc(Agent.approved_at), desc(Agent.created_at)).limit(6))).scalars().all()
    top_rated = (await db.execute(base_q.order_by(desc(Agent.avg_rating), desc(Agent.review_count)).limit(6))).scalars().all()

    total_agents = (await db.execute(select(func.count(Agent.id)).where(Agent.status == AgentStatus.APPROVED))).scalar_one()
    total_creators = (await db.execute(select(func.count(CreatorProfile.id)))).scalar_one()
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    total_categories = (await db.execute(select(func.count(Category.id)).where(Category.is_active.is_(True)))).scalar_one()

    categories = await list_categories(db)

    return {
        "featured": [_serialize_agent_card(a) for a in featured],
        "trending": [_serialize_agent_card(a) for a in trending],
        "recent": [_serialize_agent_card(a) for a in recent],
        "top_rated": [_serialize_agent_card(a) for a in top_rated],
        "categories": categories,
        "stats": {
            "published_agents": total_agents,
            "registered_creators": total_creators,
            "registered_customers": total_users,
            "categories": total_categories,
            "creator_share_pct": 85,
        },
    }


@router.get("/agents", response_model=PaginatedAgentsOut)
async def search_agents(
    q: Optional[str] = Query(default=None, description="Search name, description, or capability"),
    category: Optional[str] = Query(default=None, description="Category slug"),
    pricing_model: Optional[str] = Query(default=None, description="free|monthly|annual|one_time|pay_per_use|credit"),
    min_price: Optional[Decimal] = Query(default=None, ge=0),
    max_price: Optional[Decimal] = Query(default=None, ge=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    agent_type: Optional[str] = Query(default=None),
    sort: str = Query(default="recommended", description="recommended|popular|rating|recent|price_asc|price_desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=48),
    db: AsyncSession = Depends(get_db),
):
    filters = [Agent.status == AgentStatus.APPROVED]

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Agent.name.ilike(pattern),
                Agent.short_description.ilike(pattern),
                Agent.detailed_description.ilike(pattern),
            )
        )

    if category and category != "all":
        cat_res = await db.execute(select(Category.id).where(Category.slug == category))
        cat_id = cat_res.scalar_one_or_none()
        if not cat_id:
            return PaginatedAgentsOut(items=[], total=0, page=page, page_size=page_size, total_pages=0)
        filters.append(Agent.category_id == cat_id)

    if agent_type and agent_type != "all":
        filters.append(Agent.agent_type == agent_type)

    if pricing_model == "free":
        filters.append(Agent.is_free.is_(True))
    elif pricing_model == "paid":
        filters.append(Agent.is_free.is_(False))
    elif pricing_model in ("monthly", "annual", "one_time", "pay_per_use"):
        col = getattr(Agent, f"{pricing_model}_price")
        filters.append(col > 0)
    elif pricing_model == "credit":
        filters.append(Agent.credits_per_execution > 0)

    if min_price is not None:
        filters.append(
            or_(
                Agent.monthly_price >= min_price,
                Agent.one_time_price >= min_price,
            )
        )
    if max_price is not None:
        if max_price == 0:
            filters.append(Agent.is_free.is_(True))
        else:
            filters.append(
                or_(
                    Agent.is_free.is_(True),
                    Agent.monthly_price <= max_price,
                    Agent.one_time_price <= max_price,
                )
            )

    if min_rating is not None and min_rating > 0:
        filters.append(Agent.avg_rating >= Decimal(str(min_rating)))

    count_q = select(func.count(Agent.id)).where(*filters)
    total = (await db.execute(count_q)).scalar_one()

    order_map = {
        "recommended": [desc(Agent.is_featured), desc(Agent.avg_rating), desc(Agent.total_sales)],
        "popular": [desc(Agent.total_sales), desc(Agent.views_count)],
        "rating": [desc(Agent.avg_rating), desc(Agent.review_count)],
        "recent": [desc(Agent.approved_at), desc(Agent.created_at)],
        "price_asc": [asc(Agent.monthly_price), asc(Agent.one_time_price)],
        "price_desc": [desc(Agent.monthly_price), desc(Agent.one_time_price)],
    }
    order_clauses = order_map.get(sort, order_map["recommended"])

    query = (
        select(Agent)
        .options(selectinload(Agent.category), selectinload(Agent.creator))
        .where(*filters)
        .order_by(*order_clauses)
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    agents = (await db.execute(query)).scalars().all()
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    return PaginatedAgentsOut(
        items=[_serialize_agent_card(a) for a in agents],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/agents/{slug}", response_model=AgentDetailOut)
async def get_agent_detail(
    slug: str,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Agent)
        .options(
            selectinload(Agent.category),
            selectinload(Agent.creator),
            selectinload(Agent.tool_assignments).selectinload(AgentToolAssignment.tool),
        )
        .where(Agent.slug == slug)
    )
    agent = res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    if agent.status != AgentStatus.APPROVED:
        if not current_user or (
            current_user.role != UserRole.ADMIN and agent.creator.user_id != current_user.id
        ):
            raise HTTPException(status_code=404, detail="Agent not available")

    # Increment view counter for approved listings
    if agent.status == AgentStatus.APPROVED:
        agent.views_count += 1
        await db.commit()

    ks_count = (
        await db.execute(
            select(func.count(KnowledgeSource.id)).where(
                KnowledgeSource.agent_id == agent.id, KnowledgeSource.is_active.is_(True)
            )
        )
    ).scalar_one()

    is_saved = False
    if current_user:
        s_res = await db.execute(
            select(SavedAgent.id).where(
                SavedAgent.user_id == current_user.id, SavedAgent.agent_id == agent.id
            )
        )
        is_saved = s_res.scalar_one_or_none() is not None

    has_access, access_type = await _user_has_agent_access(db, current_user, agent)
    safety = get_safety_notice(agent, agent.category.slug)

    card = _serialize_agent_card(agent)
    return AgentDetailOut(
        **card.model_dump(),
        detailed_description=agent.detailed_description,
        features_json=agent.features_json or [],
        integrations_json=agent.integrations_json or [],
        screenshots_json=agent.screenshots_json or [],
        usage_limitations=agent.usage_limitations,
        safety_disclaimer=safety,
        max_tokens_per_run=agent.max_tokens_per_run,
        daily_execution_limit=agent.daily_execution_limit,
        current_version=agent.current_version,
        rejection_reason=agent.rejection_reason
        if (current_user and (current_user.role == UserRole.ADMIN or agent.creator.user_id == current_user.id))
        else None,
        approved_at=agent.approved_at,
        tools=[
            AgentToolOut.model_validate(ta.tool)
            for ta in agent.tool_assignments
            if ta.is_enabled and ta.tool and ta.tool.is_approved
        ],
        knowledge_sources_count=ks_count,
        is_saved=is_saved,
        has_access=has_access,
        access_type=access_type,
    )


@router.post("/agents/{agent_id}/save")
async def toggle_save_agent(
    agent_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ag_res = await db.execute(select(Agent.id).where(Agent.id == agent_id))
    if not ag_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Agent not found")

    existing = await db.execute(
        select(SavedAgent).where(
            SavedAgent.user_id == current_user.id, SavedAgent.agent_id == agent_id
        )
    )
    row = existing.scalar_one_or_none()
    if row:
        await db.delete(row)
        await db.commit()
        return {"saved": False}

    db.add(SavedAgent(user_id=current_user.id, agent_id=agent_id))
    await db.commit()
    return {"saved": True}


@router.get("/saved", response_model=list[AgentCardOut])
async def list_saved_agents(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Agent)
        .join(SavedAgent, SavedAgent.agent_id == Agent.id)
        .options(selectinload(Agent.category), selectinload(Agent.creator))
        .where(SavedAgent.user_id == current_user.id)
        .order_by(desc(SavedAgent.created_at))
    )
    return [_serialize_agent_card(a) for a in res.scalars().all()]


@router.get("/agents/{agent_id}/reviews", response_model=list[ReviewOut])
async def list_agent_reviews(agent_id: UUID, db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Review)
        .options(selectinload(Review.user))
        .where(Review.agent_id == agent_id, Review.is_hidden.is_(False))
        .order_by(desc(Review.created_at))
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
            reviewer_name=r.user.full_name if r.user else "Verified User",
        )
        for r in res.scalars().all()
    ]


@router.post("/agents/{agent_id}/reviews", response_model=ReviewOut, status_code=status.HTTP_201_CREATED)
async def create_or_update_review(
    agent_id: UUID,
    payload: ReviewCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ag_res = await db.execute(
        select(Agent).options(selectinload(Agent.creator)).where(Agent.id == agent_id)
    )
    agent = ag_res.scalar_one_or_none()
    if not agent or agent.status != AgentStatus.APPROVED:
        raise HTTPException(status_code=404, detail="Agent not found")

    has_access, access_type = await _user_has_agent_access(db, current_user, agent)
    is_verified = has_access and access_type not in (None, "creator")

    existing_res = await db.execute(
        select(Review).where(Review.agent_id == agent_id, Review.user_id == current_user.id)
    )
    review = existing_res.scalar_one_or_none()
    if review:
        review.rating = payload.rating
        review.title = payload.title
        review.comment = payload.comment.strip()
        review.is_verified_purchase = review.is_verified_purchase or is_verified
    else:
        review = Review(
            agent_id=agent_id,
            user_id=current_user.id,
            rating=payload.rating,
            title=payload.title,
            comment=payload.comment.strip(),
            is_verified_purchase=is_verified,
        )
        db.add(review)

    await db.flush()

    # Recompute aggregate rating
    agg = await db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.agent_id == agent_id, Review.is_hidden.is_(False)
        )
    )
    avg_val, count_val = agg.one()
    agent.avg_rating = Decimal(str(round(float(avg_val or 0), 2)))
    agent.review_count = int(count_val or 0)

    await db.commit()
    await db.refresh(review)

    return ReviewOut(
        id=review.id,
        agent_id=review.agent_id,
        user_id=review.user_id,
        rating=review.rating,
        title=review.title,
        comment=review.comment,
        is_verified_purchase=review.is_verified_purchase,
        is_hidden=review.is_hidden,
        created_at=review.created_at,
        reviewer_name=current_user.full_name,
        agent_name=agent.name,
    )
