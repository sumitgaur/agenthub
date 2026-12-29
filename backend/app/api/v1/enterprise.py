from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import require_enterprise_or_admin
from app.models.entities import Organization, OrganizationMember, Subscription, User
from app.schemas.schemas import OrgMemberInvite

router = APIRouter(prefix="/enterprise", tags=["Enterprise Organization"])


@router.get("/organization")
async def get_my_organization(
    current_user: User = Depends(require_enterprise_or_admin),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.organization_id:
        org = Organization(
            name=f"{current_user.full_name}'s Organization",
            owner_id=current_user.id,
            billing_email=current_user.email,
            seat_limit=25,
        )
        db.add(org)
        await db.flush()
        current_user.organization_id = org.id
        db.add(OrganizationMember(organization_id=org.id, user_id=current_user.id, member_role="owner"))
        await db.commit()

    res = await db.execute(
        select(Organization)
        .options(selectinload(Organization.members).selectinload(OrganizationMember.user))
        .where(Organization.id == current_user.organization_id)
    )
    org = res.scalar_one()

    member_ids = [m.user_id for m in org.members]
    subs_res = await db.execute(
        select(Subscription)
        .options(selectinload(Subscription.agent))
        .where(Subscription.user_id.in_(member_ids))
    )
    subs = [
        {
            "id": str(s.id),
            "agent_name": s.agent.name if s.agent else "Agent",
            "plan_type": s.plan_type.value,
            "status": s.status.value,
            "price_inr": float(s.price_inr),
        }
        for s in subs_res.scalars().all()
    ]

    return {
        "id": str(org.id),
        "name": org.name,
        "billing_email": org.billing_email,
        "seat_limit": org.seat_limit,
        "seats_used": len(org.members),
        "members": [
            {
                "id": str(m.id),
                "user_id": str(m.user_id),
                "full_name": m.user.full_name if m.user else "",
                "email": m.user.email if m.user else "",
                "member_role": m.member_role,
                "joined_at": m.created_at.isoformat(),
            }
            for m in org.members
        ],
        "subscriptions": subs,
    }


@router.post("/organization/members")
async def add_org_member(
    payload: OrgMemberInvite,
    current_user: User = Depends(require_enterprise_or_admin),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.organization_id:
        raise HTTPException(status_code=400, detail="No organization linked to account")

    org_res = await db.execute(
        select(Organization)
        .options(selectinload(Organization.members))
        .where(Organization.id == current_user.organization_id)
    )
    org = org_res.scalar_one()
    if len(org.members) >= org.seat_limit:
        raise HTTPException(status_code=400, detail="Organization seat limit reached")

    u_res = await db.execute(select(User).where(User.email == payload.email.lower()))
    target = u_res.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="No AgentHub user found with that email")

    existing = await db.execute(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == target.id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="User is already a member of this organization")

    target.organization_id = org.id
    member = OrganizationMember(
        organization_id=org.id,
        user_id=target.id,
        member_role=payload.member_role,
    )
    db.add(member)
    await db.commit()
    return {"added": True, "email": target.email, "member_role": payload.member_role}


@router.delete("/organization/members/{member_id}")
async def remove_org_member(
    member_id: UUID,
    current_user: User = Depends(require_enterprise_or_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.organization_id == current_user.organization_id,
        )
    )
    member = res.scalar_one_or_none()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    if member.member_role == "owner":
        raise HTTPException(status_code=400, detail="Cannot remove organization owner")
    await db.delete(member)
    await db.commit()
    return {"removed": True}
