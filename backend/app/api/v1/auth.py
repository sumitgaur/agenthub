from datetime import datetime, timezone

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, log_audit_event
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.entities import (
    CreatorProfile,
    Organization,
    OrganizationMember,
    RefreshToken,
    User,
    UserRole,
)
from app.schemas.schemas import (
    AuthResponse,
    CreatorProfileOut,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UserOut,
    UserUpdateRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    if payload.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot be self-registered.",
        )

    existing = await db.execute(select(User).where(User.email == payload.email.lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    org = None
    if payload.role == UserRole.ENTERPRISE:
        org = Organization(
            name=payload.organization_name or f"{payload.full_name}'s Organization",
            billing_email=payload.email.lower(),
            seat_limit=25,
        )
        db.add(org)
        await db.flush()

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        credit_balance=50,  # welcome starter credits
        organization_id=org.id if org else None,
    )
    db.add(user)
    await db.flush()

    if org:
        org.owner_id = user.id
        db.add(
            OrganizationMember(
                organization_id=org.id, user_id=user.id, member_role="owner"
            )
        )

    creator_profile = None
    if payload.role == UserRole.CREATOR:
        creator_profile = CreatorProfile(
            user_id=user.id,
            display_name=(payload.creator_display_name or payload.full_name).strip(),
            headline="AI Agent Creator on AgentHub",
        )
        db.add(creator_profile)
        await db.flush()

    access_token = create_access_token(user.id, user.role.value, user.email)
    refresh_token, refresh_exp = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(refresh_token),
            expires_at=refresh_exp,
        )
    )

    await log_audit_event(
        db,
        action="user.registered",
        entity_type="user",
        entity_id=str(user.id),
        actor=user,
        details={"role": user.role.value},
        request=request,
    )
    await db.commit()
    await db.refresh(user)
    if creator_profile:
        await db.refresh(creator_profile)

    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=UserOut.model_validate(user),
        creator_profile=CreatorProfileOut.model_validate(creator_profile) if creator_profile else None,
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(User).where(User.email == payload.email.lower()))
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact support.",
        )

    cp_res = await db.execute(select(CreatorProfile).where(CreatorProfile.user_id == user.id))
    creator_profile = cp_res.scalar_one_or_none()

    access_token = create_access_token(user.id, user.role.value, user.email)
    refresh_token, refresh_exp = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(refresh_token),
            expires_at=refresh_exp,
        )
    )
    await log_audit_event(
        db,
        action="user.login",
        entity_type="user",
        entity_id=str(user.id),
        actor=user,
        request=request,
    )
    await db.commit()

    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=UserOut.model_validate(user),
        creator_profile=CreatorProfileOut.model_validate(creator_profile) if creator_profile else None,
    )


@router.post("/refresh", response_model=AuthResponse)
async def refresh_session(payload: RefreshRequest, db: AsyncSession = Depends(get_db)):
    try:
        decoded = decode_token(payload.refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token.")

    if decoded.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type.")

    token_h = hash_token(payload.refresh_token)
    rt_res = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_h))
    rt = rt_res.scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if not rt or rt.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Refresh token has been revoked.")
    exp = rt.expires_at if rt.expires_at.tzinfo else rt.expires_at.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=401, detail="Refresh token expired.")

    user_res = await db.execute(select(User).where(User.id == rt.user_id))
    user = user_res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User unavailable.")

    # Rotate refresh token
    rt.revoked_at = now
    new_access = create_access_token(user.id, user.role.value, user.email)
    new_refresh, new_exp = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(new_refresh),
            expires_at=new_exp,
        )
    )
    cp_res = await db.execute(select(CreatorProfile).where(CreatorProfile.user_id == user.id))
    creator_profile = cp_res.scalar_one_or_none()
    await db.commit()

    return AuthResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        user=UserOut.model_validate(user),
        creator_profile=CreatorProfileOut.model_validate(creator_profile) if creator_profile else None,
    )


@router.post("/logout")
async def logout(payload: RefreshRequest, db: AsyncSession = Depends(get_db)):
    token_h = hash_token(payload.refresh_token)
    rt_res = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_h))
    rt = rt_res.scalar_one_or_none()
    if rt and not rt.revoked_at:
        rt.revoked_at = datetime.now(timezone.utc)
        await db.commit()
    return {"status": "logged_out"}


@router.get("/me")
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    cp_res = await db.execute(select(CreatorProfile).where(CreatorProfile.user_id == current_user.id))
    creator_profile = cp_res.scalar_one_or_none()
    return {
        "user": UserOut.model_validate(current_user),
        "creator_profile": CreatorProfileOut.model_validate(creator_profile) if creator_profile else None,
    }


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url.strip() or None
    await db.commit()
    await db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.post("/become-creator", response_model=CreatorProfileOut)
async def become_creator(
    display_name: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(select(CreatorProfile).where(CreatorProfile.user_id == current_user.id))
    cp = existing.scalar_one_or_none()
    if cp:
        return CreatorProfileOut.model_validate(cp)

    cp = CreatorProfile(
        user_id=current_user.id,
        display_name=display_name.strip() or current_user.full_name,
        headline="AI Agent Creator on AgentHub",
    )
    if current_user.role == UserRole.CUSTOMER:
        current_user.role = UserRole.CREATOR
    db.add(cp)
    await db.commit()
    await db.refresh(cp)
    return CreatorProfileOut.model_validate(cp)
