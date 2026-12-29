"""Idempotent database seeder with realistic Indian + global AgentHub marketplace data."""

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.entities import (
    Agent,
    AgentStatus,
    AgentTool,
    AgentToolAssignment,
    AgentType,
    AgentVersion,
    AuditLog,
    Category,
    Commission,
    Conversation,
    CreatorEarning,
    CreatorProfile,
    EarningEntryType,
    EarningStatus,
    Execution,
    ExecutionStatus,
    KnowledgeSource,
    KYCStatus,
    LedgerDirection,
    LedgerEntryType,
    Message,
    Organization,
    OrganizationMember,
    Payment,
    PaymentStatus,
    PaymentType,
    Payout,
    PayoutStatus,
    PlatformSetting,
    Purchase,
    PurchaseStatus,
    PurchaseType,
    Refund,
    RefundStatus,
    Review,
    SavedAgent,
    Subscription,
    SubscriptionPlan,
    SubscriptionStatus,
    User,
    UserRole,
)
from app.services.ai_engine import DEFAULT_HEALTHCARE_DISCLAIMER
from app.services.economics import append_ledger_entry, calculate_split, q2


CATEGORIES_SEED = [
    ("Business & Management", "business-management", "Strategy, OKRs, operations playbooks, and executive decision support.", "Briefcase", 1),
    ("Marketing & Sales", "marketing-sales", "Campaigns, outbound copy, SEO pipelines, and lead qualification.", "TrendingUp", 2),
    ("Research & Analysis", "research-analysis", "Deep competitive analysis, literature synthesis, and market sizing.", "Search", 3),
    ("Education & Learning", "education-learning", "Personalized tutors, exam prep, flashcards, and concept explainers.", "GraduationCap", 4),
    ("Coding & Development", "coding-development", "Code reviews, SQL tuning, API architecture, and test generation.", "Code2", 5),
    ("Productivity & Automation", "productivity-automation", "Workflow blueprints, meeting digests, and task orchestration.", "Zap", 6),
    ("Finance & Accounting", "finance-accounting", "GST helpers, unit economics, budget forecasting, and invoice checks.", "Wallet", 7),
    ("Customer Support", "customer-support", "Ticket triage, SLA replies, refund policies, and help-center drafts.", "Headphones", 8),
    ("Content Creation", "content-creation", "Blog posts, LinkedIn threads, video scripts, and brand copywriting.", "PenTool", 9),
    ("Personal Assistants", "personal-assistants", "Daily planning, travel itineraries, email drafting, and reminders.", "Sparkles", 10),
    ("Spirituality & Knowledge", "spirituality-knowledge", "Philosophical reflections, mindfulness routines, and classical texts.", "Compass", 11),
    ("Healthcare & Wellness", "healthcare-wellness", "Wellness habits, nutrition literacy, and educational health guides.", "HeartPulse", 12),
]

TOOLS_SEED = [
    ("calculator", "Safe Calculator", "Deterministic arithmetic evaluator for budgets, taxes, and unit economics.", "finance", "low"),
    ("seo_analyzer", "SEO Analyzer", "Checks keyword density, readability, and meta headline targets.", "marketing", "low"),
    ("market_snapshot", "Market Snapshot", "Structured TAM/SAM/SOM and Indian SaaS GTM lens.", "research", "low"),
    ("sql_explainer", "SQL & Code Inspector", "Reviews SQL queries, indexing checklists, and safe code patterns.", "engineering", "low"),
    ("json_formatter", "JSON Schema Validator", "Validates and inspects JSON payloads for API workflows.", "engineering", "low"),
    ("calendar_draft", "Schedule Builder", "Drafts milestone-based project plans and meeting agendas.", "productivity", "low"),
]


async def seed_database(db: AsyncSession) -> None:
    existing_cats = (await db.execute(select(func.count(Category.id)))).scalar_one()
    if existing_cats > 0:
        return

    now = datetime.now(timezone.utc)

    # 1. Platform Economics Settings (PRD default: 15% commission / 85% creator)
    db.add(
        PlatformSetting(
            key="economics",
            value_json={
                "default_commission_rate": "0.15",
                "processing_fee_rate": "0.02",
                "tax_rate": "0.18",
                "min_payout_amount_inr": "500.00",
            },
        )
    )

    # 2. Categories & Tools
    cat_map: dict[str, Category] = {}
    for name, slug, desc_text, icon, order in CATEGORIES_SEED:
        c = Category(name=name, slug=slug, description=desc_text, icon=icon, sort_order=order)
        db.add(c)
        cat_map[slug] = c

    tool_map: dict[str, AgentTool] = {}
    for key, name, desc_text, cat, risk in TOOLS_SEED:
        t = AgentTool(key=key, name=name, description=desc_text, category=cat, risk_level=risk, is_approved=True)
        db.add(t)
        tool_map[key] = t

    await db.flush()

    # 3. Users & Organizations
    admin_user = User(
        email="admin@agenthub.in",
        password_hash=hash_password("AdminPass123!"),
        full_name="Ananya Deshmukh",
        role=UserRole.ADMIN,
        credit_balance=500,
    )
    creator_user = User(
        email="creator@agenthub.in",
        password_hash=hash_password("CreatorPass123!"),
        full_name="Rohan Kulkarni",
        role=UserRole.CREATOR,
        credit_balance=200,
    )
    maya_user = User(
        email="maya@agenthub.in",
        password_hash=hash_password("CreatorPass123!"),
        full_name="Maya Krishnan",
        role=UserRole.CREATOR,
        credit_balance=180,
    )
    customer_user = User(
        email="customer@agenthub.in",
        password_hash=hash_password("CustomerPass123!"),
        full_name="Priya Sharma",
        role=UserRole.CUSTOMER,
        credit_balance=140,
    )
    arjun_user = User(
        email="arjun@agenthub.in",
        password_hash=hash_password("CustomerPass123!"),
        full_name="Arjun Mehta",
        role=UserRole.CUSTOMER,
        credit_balance=90,
    )
    org = Organization(name="Apex Ventures India Pvt Ltd", billing_email="enterprise@agenthub.in", seat_limit=25)
    db.add(org)
    await db.flush()

    enterprise_user = User(
        email="enterprise@agenthub.in",
        password_hash=hash_password("EnterprisePass123!"),
        full_name="Vikram Nair",
        role=UserRole.ENTERPRISE,
        credit_balance=1000,
        organization_id=org.id,
    )
    db.add_all([admin_user, creator_user, maya_user, customer_user, arjun_user, enterprise_user])
    await db.flush()

    org.owner_id = enterprise_user.id
    db.add_all([
        OrganizationMember(organization_id=org.id, user_id=enterprise_user.id, member_role="owner"),
        OrganizationMember(organization_id=org.id, user_id=arjun_user.id, member_role="member"),
    ])

    # 4. Creator Profiles
    creator_rohan = CreatorProfile(
        user_id=creator_user.id,
        display_name="Kulkarni AI Labs",
        headline="Applied AI Architect • Bengaluru",
        bio="Building battle-tested finance, SaaS GTM, and engineering agents for Indian startups and global teams.",
        website="https://kulkarniailabs.example",
        kyc_status=KYCStatus.VERIFIED,
        kyc_document_ref="********4821",
        bank_account_masked="********9012",
        ifsc_code="HDFC0001234",
        upi_id="kulkarniailabs@okhdfcbank",
        tax_id_masked="******789K",
    )
    creator_maya = CreatorProfile(
        user_id=maya_user.id,
        display_name="Indica Intelligence",
        headline="Product & Knowledge Agent Studio • Mumbai",
        bio="Specializing in research synthesis, content systems, education mentors, and responsible wellness guides.",
        website="https://indica-ai.example",
        kyc_status=KYCStatus.VERIFIED,
        kyc_document_ref="********7731",
        bank_account_masked="********3345",
        ifsc_code="ICIC0000456",
        upi_id="indicaai@okicici",
        tax_id_masked="******441M",
    )
    db.add_all([creator_rohan, creator_maya])
    await db.flush()

    # 5. Agents catalog across all 12 categories
    agents_spec = [
        dict(
            creator=creator_rohan, cat="finance-accounting", name="FinPulse GST Copilot", slug="finpulse-gst-copilot",
            color="#4F46E5", type=AgentType.TOOL_ENABLED, provider="openai", model="gpt-4o",
            short="Automates GST reconciliation notes, unit economics, and SaaS cashflow forecasting in INR.",
            detail="FinPulse GST Copilot helps Indian founders, CAs, and finance leads model runway, double-check GST HSN/tax splits, and review monthly P&L variance in plain language. Includes built-in calculator tooling and a curated Indian tax reference knowledge base.",
            instructions="You are FinPulse GST Copilot, a meticulous Indian startup finance analyst. Provide structured INR calculations, state tax assumptions explicitly, and remind users to confirm final filings with a chartered accountant.",
            features=["GST 5/12/18/28% split checks", "SaaS unit economics & CAC/LTV calculator", "Runway & burn sensitivity scenarios", "Board-ready financial summary drafts"],
            integrations=["Razorpay Reports", "Tally Export CSV", "Google Sheets"],
            models=["monthly", "annual", "credit"], monthly=999, annual=9590, one_time=0, ppu=0, credits=2, free=False,
            featured=True, views=1840, sales=64, subs=48, rating=4.9, rcount=24,
            tools=["calculator", "market_snapshot"],
            kb=[("Indian GST Slab Quick Reference", "Standard SaaS & software marketplace services attract 18% GST. Input tax credit applies to eligible B2B invoices with valid GSTIN matching GSTR-2B.")],
        ),
        dict(
            creator=creator_rohan, cat="coding-development", name="StackGuard Code Reviewer", slug="stackguard-code-reviewer",
            color="#0F172A", type=AgentType.TOOL_ENABLED, provider="openai", model="gpt-4o-mini",
            short="Reviews Python, TypeScript, and PostgreSQL queries for bugs, N+1 issues, and security flaws.",
            detail="Paste pull request diffs, FastAPI endpoints, Next.js components, or SQL queries. StackGuard identifies security vulnerabilities (OWASP Top 10), missing indexes, race conditions, and returns drop-in refactors with tests.",
            instructions="You are StackGuard Code Reviewer, a staff software engineer specializing in FastAPI, Next.js, TypeScript, and PostgreSQL. Prioritize correctness, security, and maintainability.",
            features=["FastAPI & Next.js diff audits", "PostgreSQL EXPLAIN & index tips", "OWASP security checklist", "Pytest / Vitest unit test generation"],
            integrations=["GitHub PR Snippets", "PostgreSQL 16", "OpenAPI"],
            models=["monthly", "annual", "one_time", "credit"], monthly=699, annual=6690, one_time=3499, ppu=0, credits=1, free=False,
            featured=True, views=2290, sales=91, subs=52, rating=4.8, rcount=31,
            tools=["sql_explainer", "json_formatter"],
            kb=[("PostgreSQL Indexing Checklist", "Add composite indexes matching WHERE + ORDER BY column order. Avoid leading wildcards with B-tree indexes; prefer GIN/pg_trgm for ILIKE search at scale.")],
        ),
        dict(
            creator=creator_maya, cat="marketing-sales", name="GrowthPilot GTM Agent", slug="growthpilot-gtm-agent",
            color="#059669", type=AgentType.WORKFLOW, provider="google", model="gemini-2.0-flash",
            short="Builds SEO content calendars, cold email sequences, and landing page copy tuned for India & global SaaS.",
            detail="GrowthPilot turns a one-paragraph product brief into full go-to-market campaigns: ICP personas, high-converting hero headlines, 4-touch LinkedIn/email outbound cadences, and SEO briefs ready for your marketing team.",
            instructions="You are GrowthPilot, a B2B SaaS growth strategist. Deliver specific headlines, CTAs, keyword clusters, and measurable funnel experiments.",
            features=["ICP & positioning frameworks", "4-step outbound email sequences", "SEO readability & meta checker", "Landing page conversion teardown"],
            integrations=["HubSpot Notes", "Google Search Console", "Notion"],
            models=["monthly", "annual", "pay_per_use", "credit"], monthly=799, annual=7650, one_time=0, ppu=29, credits=2, free=False,
            featured=True, views=1620, sales=53, subs=39, rating=4.7, rcount=19,
            tools=["seo_analyzer", "market_snapshot"],
            kb=[("High-Converting SaaS Hero Rules", "Lead with one clear outcome under 10 words, reinforce with a concrete metric (e.g., 85% creator share), and place one primary action above the fold.")],
        ),
        dict(
            creator=creator_maya, cat="research-analysis", name="Nexus Deep Researcher", slug="nexus-deep-researcher",
            color="#7C3AED", type=AgentType.RESEARCH, provider="google", model="gemini-2.5-pro",
            short="Synthesizes competitive landscapes, TAM/SAM/SOM estimates, and executive research memos.",
            detail="Built for founders, analysts, and strategy teams. Nexus structures messy market prompts into clean comparison matrices, risk registers, and cited assumptions ready for investor decks.",
            instructions="You are Nexus Deep Researcher, a management strategy analyst. Always distinguish sourced facts from planning assumptions and format comparisons as concise tables.",
            features=["Competitor comparison matrices", "TAM/SAM/SOM sizing frameworks", "Executive decision memos", "Hypothesis & risk mapping"],
            integrations=["PDF Excerpts", "Markdown Export", "Slack Briefs"],
            models=["monthly", "annual", "credit"], monthly=1299, annual=12490, one_time=0, ppu=0, credits=3, free=False,
            featured=True, views=1490, sales=42, subs=31, rating=4.9, rcount=17,
            tools=["market_snapshot", "calculator"],
            kb=[("Indian Digital Marketplace Benchmarks", "Healthy multi-vendor marketplaces track GMV retention, take-rate (10–20%), buyer repeat rate, and creator payout reliability.")],
        ),
        dict(
            creator=creator_rohan, cat="customer-support", name="ResolveDesk SLA Bot", slug="resolvedesk-sla-bot",
            color="#0284C7", type=AgentType.KNOWLEDGE_BASED, provider="openai", model="gpt-4o-mini",
            short="Drafts empathetic, policy-accurate support replies, refund triage notes, and macro templates.",
            detail="Keep CSAT high and handle times low. Upload your refund, shipping, or SLA policy docs as knowledge sources and ResolveDesk drafts clear, polite, policy-compliant replies in seconds.",
            instructions="You are ResolveDesk SLA Bot, a senior customer experience specialist. Be empathetic, concise, policy-compliant, and clearly outline next steps with timelines.",
            features=["Refund & billing triage drafts", "Escalation severity classification", "Help-center FAQ writer", "Knowledge-base grounded replies"],
            integrations=["Zendesk", "Freshdesk", "Intercom"],
            models=["monthly", "credit"], monthly=599, annual=5750, one_time=0, ppu=0, credits=1, free=False,
            featured=False, views=1120, sales=38, subs=27, rating=4.6, rcount=14,
            tools=["calendar_draft"],
            kb=[("Standard SaaS Refund Policy Template", "Captured payments within 7 days with zero excessive usage qualify for review. Approved refunds reverse marketplace commissions automatically.")],
        ),
        dict(
            creator=creator_maya, cat="education-learning", name="ScholarSpark Tutor", slug="scholarspark-tutor",
            color="#D97706", type=AgentType.CONVERSATIONAL, provider="google", model="gemini-2.0-flash",
            short="Free Socratic AI tutor for math, CS, physics, and competitive exam preparation.",
            detail="ScholarSpark guides students step by step instead of dumping raw answers—building active recall with quizzes, mnemonics, and structured revision plans.",
            instructions="You are ScholarSpark, a patient and encouraging Socratic tutor. Break concepts into intuitive steps, check understanding, and offer practice problems.",
            features=["Step-by-step concept breakdowns", "Active recall quiz generator", "JEE / GATE / CS study plans", "Completely free for students"],
            integrations=["Markdown Notes", "Flashcard Export"],
            models=["free"], monthly=0, annual=0, one_time=0, ppu=0, credits=0, free=True,
            featured=True, views=3410, sales=182, subs=0, rating=4.9, rcount=46,
            tools=["calculator", "calendar_draft"],
            kb=[("Spaced Repetition Schedule", "Review new concepts on Day 1, Day 3, Day 7, Day 14, and Day 30 for durable long-term recall.")],
        ),
        dict(
            creator=creator_rohan, cat="productivity-automation", name="FlowArchitect Ops", slug="flowarchitect-ops",
            color="#2563EB", type=AgentType.WORKFLOW, provider="openai", model="gpt-4o-mini",
            short="Designs end-to-end automation workflows, SOP checklists, and meeting action trackers.",
            detail="Turn repetitive manual operations into crisp automated blueprints complete with triggers, approval gates, fallback handling, and owner schedules.",
            instructions="You are FlowArchitect Ops, a business operations systems architect. Convert messy workflows into reliable step-by-step automations with clear owners and failure recovery.",
            features=["SOP & runbook generator", "Human-in-the-loop approval flows", "Meeting summary to action items", "Weekly sprint scheduling"],
            integrations=["Zapier", "Make.com", "Linear", "Slack"],
            models=["one_time", "credit"], monthly=0, annual=0, one_time=1499, ppu=0, credits=1, free=False,
            featured=False, views=980, sales=44, subs=0, rating=4.7, rcount=11,
            tools=["calendar_draft", "json_formatter"],
            kb=[],
        ),
        dict(
            creator=creator_maya, cat="content-creation", name="QuillCraft Studio", slug="quillcraft-studio",
            color="#DB2777", type=AgentType.CONVERSATIONAL, provider="openai", model="gpt-4o",
            short="Turns raw notes into polished blogs, LinkedIn carousels, YouTube scripts, and newsletters.",
            detail="Maintain a consistent, human-sounding editorial voice across every channel. QuillCraft pairs structural hooks with SEO readiness checks.",
            instructions="You are QuillCraft Studio, an executive editor and ghostwriter. Avoid fluff; use vivid verbs, crisp transitions, and scannable subheadings.",
            features=["SEO blog outlines & drafts", "LinkedIn thread & hook packs", "Video script storyboarding", "Brand tone adaptation"],
            integrations=["WordPress", "Substack", "Google Docs"],
            models=["monthly", "pay_per_use", "credit"], monthly=499, annual=4790, one_time=0, ppu=19, credits=1, free=False,
            featured=True, views=1740, sales=67, subs=41, rating=4.8, rcount=22,
            tools=["seo_analyzer"],
            kb=[],
        ),
        dict(
            creator=creator_rohan, cat="business-management", name="OKRCompass Executive", slug="okrcompass-executive",
            color="#334155", type=AgentType.CONVERSATIONAL, provider="openai", model="gpt-4o",
            short="Helps founders craft quarterly OKRs, board memos, hiring rubrics, and pricing experiments.",
            detail="Think like a seasoned COO. OKRCompass sharpens ambiguous quarterly goals into measurable outcomes with leading indicators and team alignment notes.",
            instructions="You are OKRCompass, an executive operations advisor. Focus on measurable outcomes, clear ownership, and realistic sequencing.",
            features=["Quarterly OKR drafting", "Investor update memos", "Role scorecards & interview guides", "Pricing tier experiments"],
            integrations=["Notion", "Linear", "Google Slides"],
            models=["monthly", "annual"], monthly=899, annual=8630, one_time=0, ppu=0, credits=2, free=False,
            featured=False, views=870, sales=29, subs=21, rating=4.6, rcount=9,
            tools=["calendar_draft", "market_snapshot"],
            kb=[],
        ),
        dict(
            creator=creator_maya, cat="personal-assistants", name="DayPilot Concierge", slug="daypilot-concierge",
            color="#0D9488", type=AgentType.CONVERSATIONAL, provider="google", model="gemini-2.0-flash",
            short="Organizes your day, drafts polite emails, and builds personalized travel itineraries.",
            detail="Your calm everyday assistant for time-blocking, quick travel research, gift ideas, and crisp email responses.",
            instructions="You are DayPilot Concierge, an organized and thoughtful personal assistant. Keep replies clear, prioritized, and immediately usable.",
            features=["Time-blocked daily schedules", "Email & WhatsApp reply drafting", "Weekend & business trip itineraries", "Weekly reflection prompts"],
            integrations=["Google Calendar", "Gmail Drafts"],
            models=["free"], monthly=0, annual=0, one_time=0, ppu=0, credits=0, free=True,
            featured=False, views=1380, sales=76, subs=0, rating=4.7, rcount=16,
            tools=["calendar_draft"],
            kb=[],
        ),
        dict(
            creator=creator_maya, cat="spirituality-knowledge", name="DharmaLens Reflections", slug="dharmalens-reflections",
            color="#B45309", type=AgentType.KNOWLEDGE_BASED, provider="google", model="gemini-2.0-flash",
            short="Thoughtful philosophical insights, mindfulness exercises, and classical wisdom dialogues.",
            detail="Explore Stoicism, Vedanta, mindfulness, and ethics through calm, well-sourced reflection prompts designed for daily journaling and clarity.",
            instructions="You are DharmaLens, a respectful philosophical guide. Present classical traditions accurately, stay non-dogmatic, and encourage reflective thinking.",
            features=["Daily mindfulness & journaling prompts", "Stoic & Indian philosophy comparisons", "Calm breathwork routines", "Ethical dilemma reflection"],
            integrations=["Daily Journal Export"],
            models=["one_time", "credit"], monthly=0, annual=0, one_time=499, ppu=0, credits=1, free=False,
            featured=False, views=740, sales=31, subs=0, rating=4.8, rcount=10,
            tools=[],
            kb=[("Gita & Stoic Parallels", "Both the Bhagavad Gita and Stoicism emphasize focusing wholeheartedly on right action and personal virtue while releasing attachment to uncontrollable outcomes.")],
        ),
        dict(
            creator=creator_maya, cat="healthcare-wellness", name="VitalPath Wellness Guide", slug="vitalpath-wellness-guide",
            color="#16A34A", type=AgentType.KNOWLEDGE_BASED, provider="openai", model="gpt-4o-mini",
            short="Educational nutrition literacy, sleep hygiene plans, and habit tracking — with strict safety guardrails.",
            detail="VitalPath helps you build sustainable sleep, hydration, movement, and balanced Indian nutrition habits. Clearly discloses that it provides educational wellness guidance only and never replaces licensed medical professionals.",
            instructions="You are VitalPath Wellness Guide. Share evidence-informed general wellness habits. NEVER diagnose medical conditions, prescribe medication, or discourage consulting a doctor.",
            features=["Balanced meal planning ideas", "Sleep & circadian hygiene checklist", "Desk mobility micro-breaks", "Mandatory medical safety notice"],
            integrations=["Habit Checklist Export"],
            models=["monthly", "credit"], monthly=299, annual=2870, one_time=0, ppu=0, credits=1, free=False,
            featured=False, views=1050, sales=27, subs=19, rating=4.7, rcount=8,
            tools=["calendar_draft"],
            safety=DEFAULT_HEALTHCARE_DISCLAIMER,
            kb=[("Balanced Plate Basics", "Aim for half vegetables/fiber, a quarter quality protein (dal, paneer, eggs, fish, legumes), and a quarter complex carbohydrates alongside steady hydration.")],
        ),
        # Pending review agent (for Admin moderation queue!)
        dict(
            creator=creator_rohan, cat="marketing-sales", name="PitchDeck Storyteller", slug="pitchdeck-storyteller",
            color="#6366F1", type=AgentType.CONVERSATIONAL, provider="openai", model="gpt-4o",
            short="Shapes seed & Series A investor pitch narratives, slide structures, and Q&A prep.",
            detail="Built for founders raising pre-seed to Series A rounds. Structures problem/solution/traction/ask storylines and anticipates tough VC diligence questions.",
            instructions="You are PitchDeck Storyteller, a startup fundraising coach. Keep slide narratives crisp, metric-led, and grounded in traction.",
            features=["12-slide investor narrative", "VC Q&A objection prep", "Traction metric framing"],
            integrations=["Google Slides", "Pitch"],
            models=["monthly", "credit"], monthly=1199, annual=11490, one_time=0, ppu=0, credits=2, free=False,
            featured=False, views=0, sales=0, subs=0, rating=0.0, rcount=0,
            status=AgentStatus.PENDING_REVIEW,
            tools=["market_snapshot", "calculator"],
            kb=[],
        ),
        # Draft agent (in Creator Studio!)
        dict(
            creator=creator_rohan, cat="coding-development", name="APIContract Tester", slug="apicontract-tester",
            color="#475569", type=AgentType.TOOL_ENABLED, provider="openai", model="gpt-4o-mini",
            short="Drafts OpenAPI edge-case tests and validates REST JSON contracts automatically.",
            detail="Work-in-progress developer agent for generating comprehensive API contract test suites from OpenAPI specs.",
            instructions="You are APIContract Tester. Generate boundary test cases, error status assertions, and auth checks for REST APIs.",
            features=["OpenAPI schema validation", "Negative test case matrix"],
            integrations=["OpenAPI 3.1", "Pytest"],
            models=["monthly"], monthly=399, annual=3830, one_time=0, ppu=0, credits=1, free=False,
            featured=False, views=0, sales=0, subs=0, rating=0.0, rcount=0,
            status=AgentStatus.DRAFT,
            tools=["json_formatter", "sql_explainer"],
            kb=[],
        ),
    ]

    agent_map: dict[str, Agent] = {}
    for idx, s in enumerate(agents_spec):
        st = s.get("status", AgentStatus.APPROVED)
        ag = Agent(
            creator_id=s["creator"].id,
            category_id=cat_map[s["cat"]].id,
            name=s["name"],
            slug=s["slug"],
            brand_color=s["color"],
            short_description=s["short"],
            detailed_description=s["detail"],
            agent_type=s["type"],
            model_provider=s["provider"],
            model_name=s["model"],
            system_instructions=s["instructions"],
            features_json=s["features"],
            integrations_json=s["integrations"],
            screenshots_json=[
                {"title": "Workspace Preview", "caption": f"Live {s['name']} execution view with tool traces"},
                {"title": "Structured Output", "caption": "Clean markdown, matrices, and citation cards"},
            ],
            usage_limitations="Rate-limited to protect fair usage. Always verify high-stakes outputs with a qualified domain expert.",
            safety_disclaimer=s.get("safety"),
            pricing_models_json=s["models"],
            monthly_price=Decimal(str(s["monthly"])),
            annual_price=Decimal(str(s["annual"])),
            one_time_price=Decimal(str(s["one_time"])),
            pay_per_use_price=Decimal(str(s["ppu"])),
            credits_per_execution=s["credits"],
            is_free=s["free"],
            trial_messages_limit=3,
            max_tokens_per_run=1500,
            daily_execution_limit=100,
            status=st,
            is_featured=s["featured"],
            views_count=s["views"],
            total_sales=s["sales"],
            active_subscribers=s["subs"],
            avg_rating=Decimal(str(s["rating"])),
            review_count=s["rcount"],
            approved_at=(now - timedelta(days=30 - idx)) if st == AgentStatus.APPROVED else None,
            approved_by=admin_user.id if st == AgentStatus.APPROVED else None,
            created_at=now - timedelta(days=35 - idx),
        )
        db.add(ag)
        await db.flush()
        agent_map[s["slug"]] = ag

        for tkey in s.get("tools", []):
            if tkey in tool_map:
                db.add(AgentToolAssignment(agent_id=ag.id, tool_id=tool_map[tkey].id, is_enabled=True))

        for title, content in s.get("kb", []):
            db.add(
                KnowledgeSource(
                    agent_id=ag.id,
                    title=title,
                    source_type="document",
                    content=content,
                    token_estimate=max(10, int(len(content.split()) * 1.35)),
                )
            )

        db.add(
            AgentVersion(
                agent_id=ag.id,
                version_number=1,
                config_snapshot_json={"name": ag.name, "model_name": ag.model_name, "status": st.value},
                changelog="Initial v1.0 launch release",
                created_by=s["creator"].user_id,
            )
        )

    # 6. Historical Payments, Commissions, Ledger Entries & Creator Earnings
    seed_transactions = [
        (customer_user, agent_map["finpulse-gst-copilot"], PaymentType.SUBSCRIPTION, "monthly", Decimal("999.00"), 18),
        (customer_user, agent_map["flowarchitect-ops"], PaymentType.ONE_TIME, "one_time", Decimal("1499.00"), 12),
        (arjun_user, agent_map["stackguard-code-reviewer"], PaymentType.SUBSCRIPTION, "monthly", Decimal("699.00"), 9),
        (arjun_user, agent_map["nexus-deep-researcher"], PaymentType.SUBSCRIPTION, "monthly", Decimal("1299.00"), 6),
        (enterprise_user, agent_map["finpulse-gst-copilot"], PaymentType.SUBSCRIPTION, "annual", Decimal("9590.00"), 4),
        (enterprise_user, agent_map["growthpilot-gtm-agent"], PaymentType.SUBSCRIPTION, "monthly", Decimal("799.00"), 2),
        (customer_user, agent_map["quillcraft-studio"], PaymentType.SUBSCRIPTION, "monthly", Decimal("499.00"), 1),
    ]

    recorded_payments: list[Payment] = []
    for idx, (buyer, ag, ptype, plan, base_amt, days_ago) in enumerate(seed_transactions):
        split = calculate_split(base_amt, Decimal("0.15"), Decimal("0.02"), Decimal("0.18"))
        created_ts = now - timedelta(days=days_ago)
        inv = f"INV-AH-{created_ts.strftime('%Y%m')}-100{idx + 1}"
        pid = f"pay_sbx_seed{idx + 1:04d}"
        pay = Payment(
            user_id=buyer.id,
            agent_id=ag.id,
            creator_id=ag.creator_id,
            payment_type=ptype,
            gross_amount_inr=split["gross_amount_inr"],
            processing_fee_inr=split["processing_fee_inr"],
            tax_inr=split["tax_inr"],
            net_amount_inr=split["net_amount_inr"],
            currency="INR",
            provider="razorpay_sandbox",
            provider_order_id=f"order_sbx_seed{idx + 1:04d}",
            provider_payment_id=pid,
            provider_signature="seeded_hmac_verified",
            status=PaymentStatus.CAPTURED,
            invoice_number=inv,
            metadata_json={
                "plan_type": plan,
                "agent_name": ag.name,
                "description": f"{ag.name} — {plan.replace('_', ' ').title()}",
                "base_amount_inr": str(split["base_amount_inr"]),
                "commission_rate": "0.15",
                "commission_amount_inr": str(split["commission_amount_inr"]),
                "creator_share_inr": str(split["creator_share_inr"]),
            },
            created_at=created_ts,
        )
        db.add(pay)
        await db.flush()
        recorded_payments.append(pay)

        db.add(
            Commission(
                payment_id=pay.id,
                agent_id=ag.id,
                creator_id=ag.creator_id,
                gross_amount_inr=split["base_amount_inr"],
                commission_rate=Decimal("0.15"),
                commission_amount_inr=split["commission_amount_inr"],
                creator_share_inr=split["creator_share_inr"],
                processing_fee_inr=split["processing_fee_inr"],
                tax_inr=split["tax_inr"],
                status="recorded",
                created_at=created_ts,
            )
        )
        db.add(
            CreatorEarning(
                creator_id=ag.creator_id,
                payment_id=pay.id,
                entry_type=EarningEntryType.SALE_EARNING,
                amount_inr=split["creator_share_inr"],
                status=EarningStatus.ELIGIBLE,
                available_at=created_ts,
                description=f"Sale earning (85%) — {ag.name}",
                created_at=created_ts,
            )
        )
        grp = uuid.uuid4()
        append_ledger_entry(
            db, transaction_group_id=grp, payment_id=pay.id, user_id=buyer.id,
            creator_id=ag.creator_id, agent_id=ag.id,
            entry_type=LedgerEntryType.CUSTOMER_PAYMENT, direction=LedgerDirection.CREDIT,
            amount_inr=split["gross_amount_inr"], description=f"Payment captured {inv}", reference_id=pid,
        )
        append_ledger_entry(
            db, transaction_group_id=grp, payment_id=pay.id, user_id=buyer.id,
            creator_id=ag.creator_id, agent_id=ag.id,
            entry_type=LedgerEntryType.CREATOR_EARNING, direction=LedgerDirection.DEBIT,
            amount_inr=split["creator_share_inr"], description=f"Creator share (85%) — {ag.name}", reference_id=pid,
        )
        append_ledger_entry(
            db, transaction_group_id=grp, payment_id=pay.id, user_id=buyer.id,
            creator_id=ag.creator_id, agent_id=ag.id,
            entry_type=LedgerEntryType.MARKETPLACE_COMMISSION, direction=LedgerDirection.CREDIT,
            amount_inr=split["commission_amount_inr"], description=f"Marketplace commission (15%) — {ag.name}", reference_id=pid,
        )
        append_ledger_entry(
            db, transaction_group_id=grp, payment_id=pay.id, user_id=buyer.id,
            entry_type=LedgerEntryType.TAX, direction=LedgerDirection.DEBIT,
            amount_inr=split["tax_inr"], description=f"GST on {inv}", reference_id=pid,
        )

        if ptype == PaymentType.SUBSCRIPTION:
            db.add(
                Subscription(
                    user_id=buyer.id,
                    agent_id=ag.id,
                    plan_type=SubscriptionPlan.ANNUAL if plan == "annual" else SubscriptionPlan.MONTHLY,
                    status=SubscriptionStatus.ACTIVE,
                    price_inr=base_amt,
                    current_period_start=created_ts,
                    current_period_end=created_ts + timedelta(days=365 if plan == "annual" else 30),
                    last_payment_id=pay.id,
                    provider_subscription_id=f"sub_seed_{idx + 1}",
                )
            )
        else:
            db.add(
                Purchase(
                    user_id=buyer.id,
                    agent_id=ag.id,
                    purchase_type=PurchaseType.ONE_TIME,
                    amount_inr=base_amt,
                    credits_granted=0,
                    payment_id=pay.id,
                    status=PurchaseStatus.ACTIVE,
                )
            )

    # 7. Saved agents, 1 pending refund request, 1 pending payout request
    db.add_all([
        SavedAgent(user_id=customer_user.id, agent_id=agent_map["nexus-deep-researcher"].id),
        SavedAgent(user_id=customer_user.id, agent_id=agent_map["stackguard-code-reviewer"].id),
        SavedAgent(user_id=customer_user.id, agent_id=agent_map["scholarspark-tutor"].id),
    ])

    db.add(
        Refund(
            payment_id=recorded_payments[-1].id,
            user_id=customer_user.id,
            creator_id=agent_map["quillcraft-studio"].creator_id,
            agent_id=agent_map["quillcraft-studio"].id,
            amount_inr=recorded_payments[-1].gross_amount_inr,
            reason="Accidentally subscribed to monthly instead of using credits for occasional posts.",
            status=RefundStatus.REQUESTED,
        )
    )
    db.add(
        Payout(
            creator_id=creator_rohan.id,
            amount_inr=Decimal("2500.00"),
            status=PayoutStatus.REQUESTED,
            destination_masked="kulkarniailabs@okhdfcbank",
            notes="Weekly creator settlement request",
        )
    )

    # 8. Sample Conversation & Execution History
    conv = Conversation(
        user_id=customer_user.id,
        agent_id=agent_map["finpulse-gst-copilot"].id,
        title="Calculate 18% GST split on ₹10,000 SaaS plan",
        is_demo=False,
    )
    db.add(conv)
    await db.flush()
    db.add_all([
        Message(
            conversation_id=conv.id,
            role="user",
            content="Break down 18% GST and 85/15 marketplace commission on a ₹1,000 base plan.",
            tokens_in=18,
        ),
        Message(
            conversation_id=conv.id,
            role="assistant",
            content=(
                "**FinPulse GST Copilot** — here is the exact split:\n\n"
                "- **Base Plan Price:** ₹1,000.00\n"
                "- **Creator Share (85%):** ₹850.00\n"
                "- **Marketplace Commission (15%):** ₹150.00\n"
                "- **GST (18% on base):** ₹180.00 (total customer charge: ₹1,180.00)\n\n"
                "*Tip: Confirm B2B GSTIN invoices match GSTR-2B before claiming input tax credit.*"
            ),
            tokens_in=18,
            tokens_out=72,
            cost_inr=Decimal("0.0405"),
            credits_used=0,
        ),
    ])
    db.add(
        Execution(
            customer_id=customer_user.id,
            agent_id=agent_map["finpulse-gst-copilot"].id,
            creator_id=creator_rohan.id,
            conversation_id=conv.id,
            model_provider="openai",
            model_used="gpt-4o",
            input_tokens=124,
            output_tokens=72,
            estimated_cost_inr=Decimal("0.0882"),
            credits_charged=0,
            latency_ms=412,
            status=ExecutionStatus.SUCCESS,
            is_demo=False,
        )
    )

    # 9. Customer Reviews
    seed_reviews = [
        ("finpulse-gst-copilot", customer_user, 5, "Saved our finance team hours every week", "Spot-on INR unit economics and GST slab guidance. Easily paid for itself on day one.", True),
        ("finpulse-gst-copilot", arjun_user, 5, "Must-have for Indian SaaS founders", "Clear breakdowns and great calculator tool integration.", True),
        ("stackguard-code-reviewer", arjun_user, 5, "Caught two N+1 queries immediately", "The PostgreSQL indexing suggestions cut our API p95 latency in half.", True),
        ("growthpilot-gtm-agent", enterprise_user, 5, "Sharp B2B positioning drafts", "We shipped our entire Q1 landing page copy with GrowthPilot.", True),
        ("nexus-deep-researcher", arjun_user, 5, "Board-ready market matrices", "Turned rough bullet points into an investor-grade competitive analysis.", True),
        ("scholarspark-tutor", customer_user, 5, "Best free AI tutor", "Explains algorithms step-by-step instead of just giving answers.", True),
        ("quillcraft-studio", customer_user, 4, "Strong hooks and clean tone", "Great for LinkedIn carousels and blog outlines.", True),
        ("vitalpath-wellness-guide", customer_user, 5, "Thoughtful and clearly responsible", "Appreciated the clear medical safety disclaimer and practical meal ideas.", True),
    ]
    for slug, reviewer, rating, title, comment, verified in seed_reviews:
        db.add(
            Review(
                agent_id=agent_map[slug].id,
                user_id=reviewer.id,
                rating=rating,
                title=title,
                comment=comment,
                is_verified_purchase=verified,
            )
        )

    # 10. Audit logs
    db.add_all([
        AuditLog(
            actor_id=admin_user.id,
            actor_email=admin_user.email,
            actor_role="admin",
            action="system.seeded",
            entity_type="platform",
            severity="info",
            details_json={"agents": len(agents_spec), "categories": len(CATEGORIES_SEED)},
        ),
        AuditLog(
            actor_id=creator_user.id,
            actor_email=creator_user.email,
            actor_role="creator",
            action="agent.submitted_for_review",
            entity_type="agent",
            entity_id=str(agent_map["pitchdeck-storyteller"].id),
            severity="info",
            details_json={"name": "PitchDeck Storyteller"},
        ),
    ])

    await db.commit()
