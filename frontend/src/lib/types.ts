export type UserRole = "customer" | "creator" | "admin" | "enterprise";
export type KYCStatus = "unverified" | "pending" | "verified" | "rejected";
export type AgentStatus = "draft" | "pending_review" | "approved" | "rejected" | "suspended";
export type AgentType = "conversational" | "knowledge_based" | "research" | "workflow" | "tool_enabled";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  avatar_url?: string | null;
  credit_balance: number;
  is_active: boolean;
  organization_id?: string | null;
  created_at: string;
}

export interface CreatorProfile {
  id: string;
  user_id: string;
  display_name: string;
  headline?: string | null;
  bio?: string | null;
  website?: string | null;
  kyc_status: KYCStatus;
  bank_account_masked?: string | null;
  ifsc_code?: string | null;
  upi_id?: string | null;
  tax_id_masked?: string | null;
  commission_rate_override?: string | null;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  icon: string;
  sort_order: number;
  is_active: boolean;
  default_commission_rate?: string | null;
  agent_count: number;
}

export interface AgentTool {
  id: string;
  key: string;
  name: string;
  description: string;
  category: string;
  risk_level: string;
  is_approved: boolean;
}

export interface KnowledgeSource {
  id: string;
  agent_id: string;
  title: string;
  source_type: string;
  content: string;
  token_estimate: number;
  is_active: boolean;
  created_at: string;
}

export interface AgentCard {
  id: string;
  slug: string;
  name: string;
  logo_url?: string | null;
  brand_color: string;
  short_description: string;
  agent_type: AgentType;
  model_provider: string;
  model_name: string;
  pricing_models_json: string[];
  monthly_price: string;
  annual_price: string;
  one_time_price: string;
  pay_per_use_price: string;
  credits_per_execution: number;
  is_free: boolean;
  trial_messages_limit: number;
  status: AgentStatus;
  is_featured: boolean;
  views_count: number;
  total_sales: number;
  active_subscribers: number;
  avg_rating: string;
  review_count: number;
  category: Category;
  creator: {
    id: string;
    display_name: string;
    headline?: string | null;
    kyc_status: KYCStatus;
  };
  created_at: string;
}

export interface AgentDetail extends AgentCard {
  detailed_description: string;
  features_json: string[];
  integrations_json: string[];
  screenshots_json: { title: string; caption: string }[];
  usage_limitations?: string | null;
  safety_disclaimer?: string | null;
  max_tokens_per_run: number;
  daily_execution_limit: number;
  current_version: number;
  rejection_reason?: string | null;
  approved_at?: string | null;
  tools: AgentTool[];
  knowledge_sources_count: number;
  is_saved: boolean;
  has_access: boolean;
  access_type?: string | null;
}

export interface CreatorAgentDetail extends AgentDetail {
  system_instructions: string;
  external_api_endpoint?: string | null;
  knowledge_sources: KnowledgeSource[];
  tool_ids: string[];
}

export interface PaginatedAgents {
  items: AgentCard[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface HomepageData {
  featured: AgentCard[];
  trending: AgentCard[];
  recent: AgentCard[];
  top_rated: AgentCard[];
  categories: Category[];
  stats: {
    published_agents: number;
    registered_creators: number;
    registered_customers: number;
    categories: number;
    creator_share_pct: number;
  };
}

export interface Review {
  id: string;
  agent_id: string;
  user_id: string;
  rating: number;
  title?: string | null;
  comment: string;
  is_verified_purchase: boolean;
  is_hidden: boolean;
  created_at: string;
  reviewer_name?: string | null;
  agent_name?: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls_json: { tool: string; status: string; input: string; output: string }[];
  citations_json: { source_id: string; title: string; source_type: string; excerpt: string; relevance: number }[];
  tokens_in: number;
  tokens_out: number;
  cost_inr: string;
  credits_used: number;
  created_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  agent_id: string;
  title: string;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  agent_name?: string | null;
  agent_slug?: string | null;
  agent_brand_color?: string | null;
  message_count: number;
  messages?: Message[];
}

export interface Execution {
  id: string;
  customer_id: string;
  agent_id: string;
  creator_id: string;
  model_provider: string;
  model_used: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_inr: string;
  credits_charged: number;
  latency_ms: number;
  status: string;
  error_message?: string | null;
  is_demo: boolean;
  created_at: string;
  agent_name?: string | null;
}

export interface Payment {
  id: string;
  user_id: string;
  agent_id?: string | null;
  creator_id?: string | null;
  payment_type: string;
  gross_amount_inr: string;
  processing_fee_inr: string;
  tax_inr: string;
  net_amount_inr: string;
  currency: string;
  provider: string;
  provider_order_id: string;
  provider_payment_id?: string | null;
  status: string;
  invoice_number?: string | null;
  created_at: string;
  agent_name?: string | null;
}

export interface Subscription {
  id: string;
  user_id: string;
  agent_id: string;
  plan_type: string;
  status: string;
  price_inr: string;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  canceled_at?: string | null;
  created_at: string;
  agent_name?: string | null;
  agent_slug?: string | null;
  agent_brand_color?: string | null;
}

export interface Purchase {
  id: string;
  user_id: string;
  agent_id?: string | null;
  purchase_type: string;
  amount_inr: string;
  credits_granted: number;
  status: string;
  created_at: string;
  agent_name?: string | null;
  agent_slug?: string | null;
}

export interface Refund {
  id: string;
  payment_id: string;
  user_id: string;
  creator_id?: string | null;
  agent_id?: string | null;
  amount_inr: string;
  reason: string;
  status: string;
  admin_notes?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  agent_name?: string | null;
  user_email?: string | null;
}

export interface Payout {
  id: string;
  creator_id: string;
  amount_inr: string;
  status: string;
  destination_masked: string;
  provider_payout_id?: string | null;
  processed_at?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  transaction_group_id: string;
  payment_id?: string | null;
  payout_id?: string | null;
  refund_id?: string | null;
  entry_type: string;
  direction: "debit" | "credit";
  amount_inr: string;
  currency: string;
  description: string;
  reference_id?: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  severity: string;
  details_json: Record<string, unknown>;
  ip_address?: string | null;
  created_at: string;
}

export interface CheckoutOrder {
  payment_id: string;
  provider: string;
  provider_order_id: string;
  amount_inr: string;
  tax_inr: string;
  gross_amount_inr: string;
  currency: string;
  key_id: string;
  sandbox_payment_id?: string | null;
  sandbox_signature?: string | null;
  description: string;
}
