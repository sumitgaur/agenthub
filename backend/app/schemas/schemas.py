from datetime import datetime
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.entities import (
    AgentStatus,
    AgentType,
    ExecutionStatus,
    KYCStatus,
    LedgerDirection,
    LedgerEntryType,
    PaymentStatus,
    PaymentType,
    PayoutStatus,
    PurchaseStatus,
    PurchaseType,
    RefundStatus,
    SubscriptionPlan,
    SubscriptionStatus,
    UserRole,
)


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ─── Auth & Users ─────────────────────────────────────────────────────────────


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    role: UserRole = UserRole.CUSTOMER
    organization_name: Optional[str] = Field(default=None, max_length=160)
    creator_display_name: Optional[str] = Field(default=None, max_length=160)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    avatar_url: Optional[str] = Field(default=None, max_length=500)


class UserOut(ORMModel):
    id: UUID
    email: str
    full_name: str
    role: UserRole
    avatar_url: Optional[str] = None
    credit_balance: int
    is_active: bool
    organization_id: Optional[UUID] = None
    created_at: datetime


class CreatorProfileOut(ORMModel):
    id: UUID
    user_id: UUID
    display_name: str
    headline: Optional[str] = None
    bio: Optional[str] = None
    website: Optional[str] = None
    kyc_status: KYCStatus
    bank_account_masked: Optional[str] = None
    ifsc_code: Optional[str] = None
    upi_id: Optional[str] = None
    tax_id_masked: Optional[str] = None
    commission_rate_override: Optional[Decimal] = None
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut
    creator_profile: Optional[CreatorProfileOut] = None


# ─── Categories & Tools ───────────────────────────────────────────────────────


class CategoryOut(ORMModel):
    id: UUID
    name: str
    slug: str
    description: Optional[str] = None
    icon: str
    sort_order: int
    is_active: bool
    default_commission_rate: Optional[Decimal] = None
    agent_count: int = 0


class CategoryCreateUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=120)
    description: Optional[str] = None
    icon: str = "Sparkles"
    sort_order: int = 0
    is_active: bool = True
    default_commission_rate: Optional[Decimal] = Field(default=None, ge=0, le=0.5)


class AgentToolOut(ORMModel):
    id: UUID
    key: str
    name: str
    description: str
    category: str
    risk_level: str
    is_approved: bool


# ─── Agents & Publishing ──────────────────────────────────────────────────────


class KnowledgeSourceIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    source_type: str = Field(default="text")
    content: str = Field(min_length=10, max_length=50000)


class KnowledgeSourceOut(ORMModel):
    id: UUID
    agent_id: UUID
    title: str
    source_type: str
    content: str
    token_estimate: int
    is_active: bool
    created_at: datetime


class AgentCreatorBrief(ORMModel):
    id: UUID
    display_name: str
    headline: Optional[str] = None
    kyc_status: KYCStatus


class AgentCardOut(ORMModel):
    id: UUID
    slug: str
    name: str
    logo_url: Optional[str] = None
    brand_color: str
    short_description: str
    agent_type: AgentType
    model_provider: str
    model_name: str
    pricing_models_json: list[str]
    monthly_price: Decimal
    annual_price: Decimal
    one_time_price: Decimal
    pay_per_use_price: Decimal
    credits_per_execution: int
    is_free: bool
    trial_messages_limit: int
    status: AgentStatus
    is_featured: bool
    views_count: int
    total_sales: int
    active_subscribers: int
    avg_rating: Decimal
    review_count: int
    category: CategoryOut
    creator: AgentCreatorBrief
    created_at: datetime


class AgentDetailOut(AgentCardOut):
    detailed_description: str
    features_json: list[str]
    integrations_json: list[str]
    screenshots_json: list[dict[str, str]]
    usage_limitations: Optional[str] = None
    safety_disclaimer: Optional[str] = None
    max_tokens_per_run: int
    daily_execution_limit: int
    current_version: int
    rejection_reason: Optional[str] = None
    approved_at: Optional[datetime] = None
    tools: list[AgentToolOut] = []
    knowledge_sources_count: int = 0
    is_saved: bool = False
    has_access: bool = False
    access_type: Optional[str] = None


class CreatorAgentDetailOut(AgentDetailOut):
    system_instructions: str
    external_api_endpoint: Optional[str] = None
    knowledge_sources: list[KnowledgeSourceOut] = []
    tool_ids: list[UUID] = []


class AgentCreateRequest(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    slug: Optional[str] = Field(default=None, max_length=180)
    category_id: UUID
    brand_color: str = "#4F46E5"
    logo_url: Optional[str] = None
    short_description: str = Field(min_length=15, max_length=320)
    detailed_description: str = Field(min_length=30, max_length=12000)
    agent_type: AgentType = AgentType.CONVERSATIONAL
    model_provider: str = "openai"
    model_name: str = "gpt-4o-mini"
    system_instructions: str = Field(min_length=20, max_length=12000)
    features_json: list[str] = Field(default_factory=list)
    integrations_json: list[str] = Field(default_factory=list)
    screenshots_json: list[dict[str, str]] = Field(default_factory=list)
    usage_limitations: Optional[str] = None
    safety_disclaimer: Optional[str] = None
    external_api_endpoint: Optional[str] = None
    pricing_models_json: list[str] = Field(default_factory=lambda: ["monthly"])
    monthly_price: Decimal = Field(default=Decimal("499.00"), ge=0)
    annual_price: Decimal = Field(default=Decimal("4790.00"), ge=0)
    one_time_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    pay_per_use_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    credits_per_execution: int = Field(default=1, ge=0, le=100)
    is_free: bool = False
    trial_messages_limit: int = Field(default=3, ge=0, le=20)
    max_tokens_per_run: int = Field(default=1500, ge=200, le=8000)
    daily_execution_limit: int = Field(default=100, ge=5, le=2000)
    tool_ids: list[UUID] = Field(default_factory=list)
    changelog: Optional[str] = "Initial release"


class AgentUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=3, max_length=160)
    category_id: Optional[UUID] = None
    brand_color: Optional[str] = None
    logo_url: Optional[str] = None
    short_description: Optional[str] = Field(default=None, min_length=15, max_length=320)
    detailed_description: Optional[str] = Field(default=None, min_length=30, max_length=12000)
    agent_type: Optional[AgentType] = None
    model_provider: Optional[str] = None
    model_name: Optional[str] = None
    system_instructions: Optional[str] = Field(default=None, min_length=20, max_length=12000)
    features_json: Optional[list[str]] = None
    integrations_json: Optional[list[str]] = None
    screenshots_json: Optional[list[dict[str, str]]] = None
    usage_limitations: Optional[str] = None
    safety_disclaimer: Optional[str] = None
    external_api_endpoint: Optional[str] = None
    pricing_models_json: Optional[list[str]] = None
    monthly_price: Optional[Decimal] = Field(default=None, ge=0)
    annual_price: Optional[Decimal] = Field(default=None, ge=0)
    one_time_price: Optional[Decimal] = Field(default=None, ge=0)
    pay_per_use_price: Optional[Decimal] = Field(default=None, ge=0)
    credits_per_execution: Optional[int] = Field(default=None, ge=0, le=100)
    is_free: Optional[bool] = None
    trial_messages_limit: Optional[int] = Field(default=None, ge=0, le=20)
    max_tokens_per_run: Optional[int] = Field(default=None, ge=200, le=8000)
    daily_execution_limit: Optional[int] = Field(default=None, ge=5, le=2000)
    tool_ids: Optional[list[UUID]] = None
    changelog: Optional[str] = "Updated agent configuration"


class AgentVersionOut(ORMModel):
    id: UUID
    agent_id: UUID
    version_number: int
    changelog: Optional[str] = None
    created_at: datetime


class PaginatedAgentsOut(BaseModel):
    items: list[AgentCardOut]
    total: int
    page: int
    page_size: int
    total_pages: int


# ─── Creator Profile / KYC / Payouts ──────────────────────────────────────────


class CreatorProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    headline: Optional[str] = Field(default=None, max_length=240)
    bio: Optional[str] = Field(default=None, max_length=2000)
    website: Optional[str] = Field(default=None, max_length=400)


class CreatorKYCSubmitRequest(BaseModel):
    kyc_document_ref: str = Field(min_length=4, max_length=120)
    bank_account_number: str = Field(min_length=8, max_length=24)
    ifsc_code: str = Field(min_length=6, max_length=20)
    upi_id: Optional[str] = Field(default=None, max_length=120)
    tax_id: str = Field(min_length=5, max_length=32)


class PayoutRequestIn(BaseModel):
    amount_inr: Decimal = Field(gt=0)
    notes: Optional[str] = Field(default=None, max_length=300)


class PayoutOut(ORMModel):
    id: UUID
    creator_id: UUID
    amount_inr: Decimal
    status: PayoutStatus
    destination_masked: str
    provider_payout_id: Optional[str] = None
    processed_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime


# ─── Chat & Executions ────────────────────────────────────────────────────────


class MessageOut(ORMModel):
    id: UUID
    conversation_id: UUID
    role: str
    content: str
    tool_calls_json: list[dict[str, Any]]
    citations_json: list[dict[str, Any]]
    tokens_in: int
    tokens_out: int
    cost_inr: Decimal
    credits_used: int
    created_at: datetime


class ConversationOut(ORMModel):
    id: UUID
    user_id: UUID
    agent_id: UUID
    title: str
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    agent_name: Optional[str] = None
    agent_slug: Optional[str] = None
    agent_brand_color: Optional[str] = None
    message_count: int = 0


class ConversationDetailOut(ConversationOut):
    messages: list[MessageOut] = []


class ChatSendRequest(BaseModel):
    agent_id: UUID
    conversation_id: Optional[UUID] = None
    message: str = Field(min_length=1, max_length=6000)
    is_demo: bool = False


class ChatSendResponse(BaseModel):
    conversation_id: UUID
    user_message: MessageOut
    assistant_message: MessageOut
    execution_id: UUID
    credits_remaining: int
    demo_messages_remaining: Optional[int] = None
    safety_notice: Optional[str] = None


class ExecutionOut(ORMModel):
    id: UUID
    customer_id: UUID
    agent_id: UUID
    creator_id: UUID
    model_provider: str
    model_used: str
    input_tokens: int
    output_tokens: int
    estimated_cost_inr: Decimal
    credits_charged: int
    latency_ms: int
    status: ExecutionStatus
    error_message: Optional[str] = None
    is_demo: bool
    created_at: datetime
    agent_name: Optional[str] = None


# ─── Payments, Subscriptions, Credits, Refunds ────────────────────────────────


class CheckoutOrderRequest(BaseModel):
    agent_id: Optional[UUID] = None
    plan_type: str  # "monthly" | "annual" | "one_time" | "pay_per_use" | "credits_pack"
    credits_pack_size: Optional[int] = None  # 100 | 500 | 1500
    idempotency_key: Optional[str] = None


class CheckoutOrderResponse(BaseModel):
    payment_id: UUID
    provider: str
    provider_order_id: str
    amount_inr: Decimal
    tax_inr: Decimal
    gross_amount_inr: Decimal
    currency: str = "INR"
    key_id: str
    sandbox_payment_id: Optional[str] = None
    sandbox_signature: Optional[str] = None
    description: str


class VerifyPaymentRequest(BaseModel):
    payment_id: UUID
    provider_order_id: str
    provider_payment_id: str
    provider_signature: str


class PaymentOut(ORMModel):
    id: UUID
    user_id: UUID
    agent_id: Optional[UUID] = None
    creator_id: Optional[UUID] = None
    payment_type: PaymentType
    gross_amount_inr: Decimal
    processing_fee_inr: Decimal
    tax_inr: Decimal
    net_amount_inr: Decimal
    currency: str
    provider: str
    provider_order_id: str
    provider_payment_id: Optional[str] = None
    status: PaymentStatus
    invoice_number: Optional[str] = None
    created_at: datetime
    agent_name: Optional[str] = None


class SubscriptionOut(ORMModel):
    id: UUID
    user_id: UUID
    agent_id: UUID
    plan_type: SubscriptionPlan
    status: SubscriptionStatus
    price_inr: Decimal
    current_period_start: datetime
    current_period_end: datetime
    cancel_at_period_end: bool
    canceled_at: Optional[datetime] = None
    created_at: datetime
    agent_name: Optional[str] = None
    agent_slug: Optional[str] = None
    agent_brand_color: Optional[str] = None


class PurchaseOut(ORMModel):
    id: UUID
    user_id: UUID
    agent_id: Optional[UUID] = None
    purchase_type: PurchaseType
    amount_inr: Decimal
    credits_granted: int
    status: PurchaseStatus
    created_at: datetime
    agent_name: Optional[str] = None
    agent_slug: Optional[str] = None


class RefundRequestIn(BaseModel):
    payment_id: UUID
    reason: str = Field(min_length=10, max_length=1000)


class RefundOut(ORMModel):
    id: UUID
    payment_id: UUID
    user_id: UUID
    creator_id: Optional[UUID] = None
    agent_id: Optional[UUID] = None
    amount_inr: Decimal
    reason: str
    status: RefundStatus
    admin_notes: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    created_at: datetime
    agent_name: Optional[str] = None
    user_email: Optional[str] = None


class LedgerEntryOut(ORMModel):
    id: UUID
    transaction_group_id: UUID
    payment_id: Optional[UUID] = None
    payout_id: Optional[UUID] = None
    refund_id: Optional[UUID] = None
    user_id: Optional[UUID] = None
    creator_id: Optional[UUID] = None
    agent_id: Optional[UUID] = None
    entry_type: LedgerEntryType
    direction: LedgerDirection
    amount_inr: Decimal
    currency: str
    description: str
    reference_id: Optional[str] = None
    created_at: datetime


# ─── Reviews ──────────────────────────────────────────────────────────────────


class ReviewCreateRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: Optional[str] = Field(default=None, max_length=160)
    comment: str = Field(min_length=5, max_length=2000)


class ReviewOut(ORMModel):
    id: UUID
    agent_id: UUID
    user_id: UUID
    rating: int
    title: Optional[str] = None
    comment: str
    is_verified_purchase: bool
    is_hidden: bool
    created_at: datetime
    reviewer_name: Optional[str] = None
    agent_name: Optional[str] = None


# ─── Admin / Moderation / Audit / Enterprise ──────────────────────────────────


class AdminAgentDecision(BaseModel):
    decision: str  # "approve" | "reject" | "suspend" | "feature" | "unfeature"
    reason: Optional[str] = None


class AdminRefundDecision(BaseModel):
    decision: str  # "approve" | "reject"
    admin_notes: Optional[str] = None


class AdminPayoutDecision(BaseModel):
    decision: str  # "complete" | "reject"
    notes: Optional[str] = None


class CommissionSettingsUpdate(BaseModel):
    default_commission_rate: Decimal = Field(ge=0, le=0.5)
    processing_fee_rate: Optional[Decimal] = Field(default=None, ge=0, le=0.1)
    tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=0.3)
    min_payout_amount_inr: Optional[Decimal] = Field(default=None, ge=100)


class AuditLogOut(ORMModel):
    id: UUID
    actor_id: Optional[UUID] = None
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    severity: str
    details_json: dict[str, Any]
    ip_address: Optional[str] = None
    created_at: datetime


class OrgMemberInvite(BaseModel):
    email: EmailStr
    member_role: str = "member"
