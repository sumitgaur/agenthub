from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.entities import (
    Agent,
    AgentStatus,
    AgentToolAssignment,
    Conversation,
    Execution,
    ExecutionStatus,
    KnowledgeSource,
    Message,
    Purchase,
    PurchaseStatus,
    Subscription,
    SubscriptionStatus,
    User,
    UserRole,
)
from app.schemas.schemas import (
    ChatSendRequest,
    ChatSendResponse,
    ConversationDetailOut,
    ConversationOut,
    ExecutionOut,
    MessageOut,
)
from app.services.ai_engine import execute_agent

router = APIRouter(prefix="/chat", tags=["Agent Execution & Chat"])


async def _check_entitlement(db: AsyncSession, user: User, agent: Agent) -> str:
    if agent.is_free:
        return "free"
    if user.role == UserRole.ADMIN:
        return "admin"
    if agent.creator.user_id == user.id:
        return "creator"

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
            return "subscription"

    pur_res = await db.execute(
        select(Purchase).where(
            Purchase.user_id == user.id,
            Purchase.agent_id == agent.id,
            Purchase.status == PurchaseStatus.ACTIVE,
        )
    )
    if pur_res.scalars().first():
        return "one_time"

    if user.credit_balance >= max(1, agent.credits_per_execution):
        return "credits"

    return "none"


@router.get("/conversations", response_model=list[ConversationOut])
async def list_conversations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Conversation)
        .options(selectinload(Conversation.agent))
        .where(Conversation.user_id == current_user.id)
        .order_by(desc(Conversation.updated_at))
        .limit(100)
    )
    convs = res.scalars().all()
    if not convs:
        return []

    counts_res = await db.execute(
        select(Message.conversation_id, func.count(Message.id))
        .where(Message.conversation_id.in_([c.id for c in convs]))
        .group_by(Message.conversation_id)
    )
    counts = dict(counts_res.all())

    return [
        ConversationOut(
            id=c.id,
            user_id=c.user_id,
            agent_id=c.agent_id,
            title=c.title,
            is_demo=c.is_demo,
            created_at=c.created_at,
            updated_at=c.updated_at,
            agent_name=c.agent.name if c.agent else None,
            agent_slug=c.agent.slug if c.agent else None,
            agent_brand_color=c.agent.brand_color if c.agent else None,
            message_count=counts.get(c.id, 0),
        )
        for c in convs
    ]


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailOut)
async def get_conversation(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Conversation)
        .options(selectinload(Conversation.messages), selectinload(Conversation.agent))
        .where(Conversation.id == conversation_id)
    )
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    # Strict tenant isolation
    if conv.user_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Access denied")

    return ConversationDetailOut(
        id=conv.id,
        user_id=conv.user_id,
        agent_id=conv.agent_id,
        title=conv.title,
        is_demo=conv.is_demo,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        agent_name=conv.agent.name if conv.agent else None,
        agent_slug=conv.agent.slug if conv.agent else None,
        agent_brand_color=conv.agent.brand_color if conv.agent else None,
        message_count=len(conv.messages),
        messages=[MessageOut.model_validate(m) for m in conv.messages],
    )


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Conversation).where(Conversation.id == conversation_id))
    conv = res.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if conv.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    await db.delete(conv)
    await db.commit()
    return {"deleted": True}


@router.post("/send", response_model=ChatSendResponse)
async def send_chat_message(
    payload: ChatSendRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ag_res = await db.execute(
        select(Agent)
        .options(
            selectinload(Agent.category),
            selectinload(Agent.creator),
            selectinload(Agent.knowledge_sources),
            selectinload(Agent.tool_assignments).selectinload(AgentToolAssignment.tool),
        )
        .where(Agent.id == payload.agent_id)
    )
    agent = ag_res.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    if agent.status != AgentStatus.APPROVED and current_user.role != UserRole.ADMIN and agent.creator.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Agent is not published")

    # Daily execution limit check
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    daily_count = (
        await db.execute(
            select(func.count(Execution.id)).where(
                Execution.customer_id == current_user.id,
                Execution.agent_id == agent.id,
                Execution.created_at >= today_start,
            )
        )
    ).scalar_one()
    if daily_count >= agent.daily_execution_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Daily execution limit ({agent.daily_execution_limit}) reached for this agent.",
        )

    entitlement = await _check_entitlement(db, current_user, agent)
    demo_mode = payload.is_demo or (entitlement == "none")
    demo_remaining = None
    credits_to_charge = 0

    if demo_mode and entitlement == "none":
        demo_used = (
            await db.execute(
                select(func.count(Execution.id)).where(
                    Execution.customer_id == current_user.id,
                    Execution.agent_id == agent.id,
                    Execution.is_demo.is_(True),
                )
            )
        ).scalar_one()
        if demo_used >= agent.trial_messages_limit:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Free demo limit reached. Subscribe, purchase this agent, or top up usage credits to continue.",
            )
        demo_remaining = max(0, agent.trial_messages_limit - demo_used - 1)
    elif not demo_mode and entitlement == "credits":
        credits_to_charge = max(1, agent.credits_per_execution)
        if current_user.credit_balance < credits_to_charge:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Insufficient usage credits. Please top up credits or subscribe.",
            )

    # Fetch or create conversation
    if payload.conversation_id:
        c_res = await db.execute(
            select(Conversation)
            .options(selectinload(Conversation.messages))
            .where(Conversation.id == payload.conversation_id)
        )
        conv = c_res.scalar_one_or_none()
        if not conv or conv.user_id != current_user.id:
            raise HTTPException(status_code=404, detail="Conversation not found")
        history = [{"role": m.role, "content": m.content} for m in conv.messages[-10:]]
    else:
        title = payload.message.strip()[:56] + ("..." if len(payload.message.strip()) > 56 else "")
        conv = Conversation(
            user_id=current_user.id,
            agent_id=agent.id,
            title=title or agent.name,
            is_demo=demo_mode,
        )
        db.add(conv)
        await db.flush()
        history = []

    user_msg = Message(
        conversation_id=conv.id,
        role="user",
        content=payload.message.strip(),
        tokens_in=max(1, len(payload.message.split())),
    )
    db.add(user_msg)
    await db.flush()

    approved_tools = [
        ta.tool for ta in agent.tool_assignments if ta.is_enabled and ta.tool and ta.tool.is_approved
    ]
    result = await execute_agent(
        agent=agent,
        user_message=payload.message.strip(),
        history=history,
        knowledge_sources=list(agent.knowledge_sources),
        approved_tools=approved_tools,
        category_slug=agent.category.slug if agent.category else "",
        is_demo=demo_mode,
    )

    if credits_to_charge > 0 and result["status"] == "success":
        current_user.credit_balance = max(0, current_user.credit_balance - credits_to_charge)
    else:
        credits_to_charge = 0

    assistant_msg = Message(
        conversation_id=conv.id,
        role="assistant",
        content=result["content"],
        tool_calls_json=result["tool_calls"],
        citations_json=result["citations"],
        tokens_in=result["tokens_in"],
        tokens_out=result["tokens_out"],
        cost_inr=Decimal(str(result["cost_inr"])),
        credits_used=credits_to_charge,
    )
    db.add(assistant_msg)

    execution = Execution(
        customer_id=current_user.id,
        agent_id=agent.id,
        creator_id=agent.creator_id,
        conversation_id=conv.id,
        model_provider=agent.model_provider,
        model_used=agent.model_name,
        input_tokens=result["tokens_in"],
        output_tokens=result["tokens_out"],
        estimated_cost_inr=Decimal(str(result["cost_inr"])),
        credits_charged=credits_to_charge,
        latency_ms=result["latency_ms"],
        status=ExecutionStatus(result["status"]),
        error_message=result["error_message"],
        is_demo=demo_mode,
    )
    db.add(execution)
    conv.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user_msg)
    await db.refresh(assistant_msg)
    await db.refresh(execution)

    return ChatSendResponse(
        conversation_id=conv.id,
        user_message=MessageOut.model_validate(user_msg),
        assistant_message=MessageOut.model_validate(assistant_msg),
        execution_id=execution.id,
        credits_remaining=current_user.credit_balance,
        demo_messages_remaining=demo_remaining,
        safety_notice=result["safety_notice"],
    )


@router.get("/executions", response_model=list[ExecutionOut])
async def list_my_executions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Execution, Agent.name)
        .join(Agent, Agent.id == Execution.agent_id)
        .where(Execution.customer_id == current_user.id)
        .order_by(desc(Execution.created_at))
        .limit(100)
    )
    return [
        ExecutionOut(
            **ExecutionOut.model_validate(ex).model_dump(exclude={"agent_name"}),
            agent_name=agent_name,
        )
        for ex, agent_name in res.all()
    ]
