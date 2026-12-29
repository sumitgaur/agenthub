"""Marketplace economics, configurable commission resolution, and ledger helpers."""

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.entities import (
    Agent,
    Category,
    CreatorEarning,
    CreatorProfile,
    EarningStatus,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    PlatformSetting,
)

MONEY_Q = Decimal("0.01")


def q2(value: Decimal | int | float | str) -> Decimal:
    return Decimal(str(value)).quantize(MONEY_Q, rounding=ROUND_HALF_UP)


async def get_economic_settings(db: AsyncSession) -> dict[str, Decimal]:
    result = await db.execute(select(PlatformSetting).where(PlatformSetting.key == "economics"))
    row = result.scalar_one_or_none()
    if row and isinstance(row.value_json, dict):
        return {
            "default_commission_rate": Decimal(
                str(row.value_json.get("default_commission_rate", settings.default_commission_rate))
            ),
            "processing_fee_rate": Decimal(
                str(row.value_json.get("processing_fee_rate", settings.payment_processing_fee_rate))
            ),
            "tax_rate": Decimal(str(row.value_json.get("tax_rate", settings.tax_rate))),
            "min_payout_amount_inr": q2(
                row.value_json.get("min_payout_amount_inr", settings.min_payout_amount_inr)
            ),
        }
    return {
        "default_commission_rate": settings.default_commission_rate,
        "processing_fee_rate": settings.payment_processing_fee_rate,
        "tax_rate": settings.tax_rate,
        "min_payout_amount_inr": q2(settings.min_payout_amount_inr),
    }


async def resolve_commission_rate(
    db: AsyncSession,
    creator: Optional[CreatorProfile] = None,
    category: Optional[Category] = None,
) -> Decimal:
    """Precedence: creator override > category override > platform default (15%)."""
    if creator and creator.commission_rate_override is not None:
        return Decimal(str(creator.commission_rate_override))
    if category and category.default_commission_rate is not None:
        return Decimal(str(category.default_commission_rate))
    econ = await get_economic_settings(db)
    return econ["default_commission_rate"]


def calculate_split(
    base_amount: Decimal,
    commission_rate: Decimal,
    processing_fee_rate: Decimal,
    tax_rate: Decimal,
) -> dict[str, Decimal]:
    """
    Calculates marketplace split clearly and transparently:
    - Example (PRD): ₹1,000 base => ₹850 creator share (85%) / ₹150 commission (15%)
      before applicable taxes & payment processing fees.
    """
    base = q2(base_amount)
    tax = q2(base * tax_rate)
    gross = q2(base + tax)
    processing_fee = q2(gross * processing_fee_rate)
    commission = q2(base * commission_rate)
    creator_share = q2(base - commission)
    net_marketplace = q2(gross - creator_share - processing_fee - tax)
    return {
        "base_amount_inr": base,
        "tax_inr": tax,
        "gross_amount_inr": gross,
        "processing_fee_inr": processing_fee,
        "commission_rate": commission_rate,
        "commission_amount_inr": commission,
        "creator_share_inr": creator_share,
        "net_amount_inr": net_marketplace,
    }


def append_ledger_entry(
    db: AsyncSession,
    *,
    transaction_group_id: UUID,
    entry_type: LedgerEntryType,
    direction: LedgerDirection,
    amount_inr: Decimal,
    description: str,
    payment_id: Optional[UUID] = None,
    payout_id: Optional[UUID] = None,
    refund_id: Optional[UUID] = None,
    user_id: Optional[UUID] = None,
    creator_id: Optional[UUID] = None,
    agent_id: Optional[UUID] = None,
    reference_id: Optional[str] = None,
) -> LedgerEntry:
    entry = LedgerEntry(
        transaction_group_id=transaction_group_id,
        payment_id=payment_id,
        payout_id=payout_id,
        refund_id=refund_id,
        user_id=user_id,
        creator_id=creator_id,
        agent_id=agent_id,
        entry_type=entry_type,
        direction=direction,
        amount_inr=q2(abs(amount_inr)),
        currency="INR",
        description=description[:320],
        reference_id=reference_id,
    )
    db.add(entry)
    return entry


async def get_creator_balances(db: AsyncSession, creator_id: UUID) -> dict[str, Decimal]:
    """Compute creator balances strictly from immutable creator_earnings rows."""
    res_total = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.entry_type.in_(["sale_earning", "adjustment"]),
            CreatorEarning.status != EarningStatus.REVERSED,
        )
    )
    total_earned = q2(res_total.scalar_one() or 0)

    res_available = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.status.in_([EarningStatus.ELIGIBLE, EarningStatus.PAID]),
        )
    )
    # Net sum across sale_earning (+), refund_reversal (-), payout_debit (-), adjustment (+/-)
    res_net = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.status != EarningStatus.PENDING,
        )
    )
    available_balance = q2(res_net.scalar_one() or 0)

    res_pending = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.status == EarningStatus.PENDING,
        )
    )
    pending_balance = q2(res_pending.scalar_one() or 0)

    res_paid = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.entry_type == "payout_debit",
        )
    )
    total_paid_out = q2(abs(res_paid.scalar_one() or 0))

    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    res_month = await db.execute(
        select(func.coalesce(func.sum(CreatorEarning.amount_inr), 0)).where(
            CreatorEarning.creator_id == creator_id,
            CreatorEarning.entry_type == "sale_earning",
            CreatorEarning.created_at >= month_start,
        )
    )
    monthly_revenue = q2(res_month.scalar_one() or 0)

    return {
        "total_earnings": total_earned,
        "monthly_revenue": monthly_revenue,
        "eligible_balance": max(Decimal("0.00"), available_balance),
        "pending_balance": max(Decimal("0.00"), pending_balance),
        "total_paid_out": total_paid_out,
        "_raw_available_check": q2(res_available.scalar_one() or 0),
    }


def generate_invoice_number(sequence_hint: str) -> str:
    now = datetime.now(timezone.utc)
    return f"INV-AH-{now.strftime('%Y%m')}-{sequence_hint[:6].upper()}"
