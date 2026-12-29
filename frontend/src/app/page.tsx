"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  Bot,
  ChevronDown,
  Flame,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { HomepageData } from "@/lib/types";
import { AgentCard } from "@/components/AgentCard";
import { CategoryIcon } from "@/components/CategoryIcon";

const QUICK_PROMPTS = ["GST & Finance", "Code Review", "SEO & Growth", "Research Memo", "Free Tutor", "Wellness"];

const TESTIMONIALS = [
  {
    name: "Siddharth Rao",
    role: "Founder, FinStack Bengaluru",
    quote:
      "Instead of hiring three consultants or stitching fragile prompts, we subscribed to FinPulse and StackGuard on AgentHub in five minutes. ROI was immediate.",
  },
  {
    name: "Meera Subramanian",
    role: "Independent AI Creator, Chennai",
    quote:
      "Publishing my workflow agent without managing billing, GST invoices, or auth saved weeks of engineering. Getting an 85% revenue share makes it truly sustainable.",
  },
  {
    name: "Kabir Malhotra",
    role: "Head of Operations, Northstar SaaS",
    quote:
      "Having one unified dashboard for subscriptions, usage limits, invoices, and verified agent reviews gives our leadership complete confidence.",
  },
];

const FAQS = [
  {
    q: "How does AgentHub protect my data and API keys?",
    a: "Every agent runs inside a controlled, configuration-based execution engine on the backend. Secret API keys are never exposed to the browser, arbitrary uploaded code is never executed, and strict tenant isolation prevents cross-user data access.",
  },
  {
    q: "How much do creators earn on AgentHub?",
    a: "Creators keep 85% of the base sale price and AgentHub takes a configurable 15% marketplace commission (before applicable taxes, gateway processing fees, and refunds). Every rupee is tracked in an immutable financial ledger.",
  },
  {
    q: "Can I try an AI agent before paying?",
    a: "Yes. Visitors can browse the full marketplace without signing in, and every published agent includes Try Demo preview messages so you can test output quality and tool usage before subscribing or buying.",
  },
  {
    q: "Are Healthcare & Wellness agents safe to use?",
    a: "All Healthcare & Wellness listings carry mandatory safety disclaimers making clear they offer general educational wellness guidance only and never replace qualified medical professionals.",
  },
  {
    q: "Which payment models are supported?",
    a: "AgentHub supports Monthly Subscriptions, Annual Subscriptions (discounted), One-Time Purchases, Pay-Per-Use bundles, and flexible Usage Credits powered by Razorpay (sandbox mode enabled by default for evaluation).",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [data, setData] = useState<HomepageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiFetch<HomepageData>("/marketplace/home", { skipAuth: true })
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(query.trim() ? `/agents?q=${encodeURIComponent(query.trim())}` : "/agents");
  };

  return (
    <div className="pb-12">
      {/* ─── Hero Section ─── */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(79,70,229,0.10),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(5,150,105,0.07),_transparent_50%)] pointer-events-none" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/80 px-3.5 py-1 text-xs font-semibold text-indigo-700">
                <Sparkles className="h-3.5 w-3.5" />
                India&apos;s Multi-Vendor AI Agent Marketplace · Going Global
              </div>

              <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl leading-[1.08]">
                Discover AI. <br className="hidden sm:block" />
                Delegate Work. <br />
                <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
                  Unlock Possibilities.
                </span>
              </h1>

              <p className="mt-5 max-w-2xl text-lg text-slate-600 leading-relaxed">
                Find, compare, and deploy verified AI agents for finance, coding, research, growth, and everyday work — or publish your own and earn an <strong>85% recurring revenue share</strong>.
              </p>

              {/* Hero Search */}
              <form
                onSubmit={submitSearch}
                className="mt-8 flex flex-col sm:flex-row gap-2.5 max-w-xl"
              >
                <div className="relative flex-1">
                  <Search className="h-5 w-5 text-slate-400 absolute left-4 top-3.5" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="What work do you want to delegate today?"
                    className="w-full rounded-2xl border border-slate-300 bg-white py-3.5 pl-12 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm shadow-indigo-200 hover:bg-indigo-700 transition shrink-0"
                >
                  Search Agents
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {/* Quick Chips */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-400">Popular:</span>
                {QUICK_PROMPTS.map((chip) => (
                  <Link
                    key={chip}
                    href={`/agents?q=${encodeURIComponent(chip.split("&")[0].trim())}`}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition"
                  >
                    {chip}
                  </Link>
                ))}
              </div>
            </div>

            {/* Right Spotlight Card */}
            <div className="lg:col-span-5">
              <div className="card-surface p-6 shadow-xl shadow-slate-200/60 relative">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Marketplace Cycle
                  </span>
                  <span className="text-xs font-semibold text-slate-400">85% / 15% Split</span>
                </div>

                <div className="mt-5 space-y-3">
                  {[
                    {
                      title: "Creator Publishes Agent",
                      desc: "Configure model, instructions, knowledge base & approved tools.",
                      color: "bg-indigo-50 text-indigo-700",
                      icon: Bot,
                    },
                    {
                      title: "Admin Verifies & Approves",
                      desc: "Quality, security guardrails & healthcare disclaimers reviewed.",
                      color: "bg-violet-50 text-violet-700",
                      icon: ShieldCheck,
                    },
                    {
                      title: "Customer Subscribes & Chats",
                      desc: "HMAC-verified INR checkout with instant metered execution.",
                      color: "bg-sky-50 text-sky-700",
                      icon: Zap,
                    },
                    {
                      title: "Automated Ledger Settlement",
                      desc: "₹1,000 sale → ₹850 creator share + ₹150 marketplace fee.",
                      color: "bg-emerald-50 text-emerald-700",
                      icon: Wallet,
                    },
                  ].map((step) => (
                    <div
                      key={step.title}
                      className="flex items-start gap-3.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                    >
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${step.color}`}>
                        <step.icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{step.title}</p>
                        <p className="text-xs text-slate-600 mt-0.5">{step.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex gap-2.5">
                  <Link
                    href="/agents"
                    className="flex-1 text-center rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
                  >
                    Explore Catalog
                  </Link>
                  <Link
                    href="/register?role=creator"
                    className="flex-1 text-center rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                  >
                    Publish an Agent
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Live Stats Strip */}
          <div className="mt-14 grid grid-cols-2 gap-4 border-t border-slate-100 pt-8 sm:grid-cols-4">
            {[
              { label: "Published Agents", value: data ? `${data.stats.published_agents}+` : "12+" },
              { label: "Categories", value: data ? `${data.stats.categories}` : "12" },
              { label: "Creator Revenue Share", value: "85%" },
              { label: "Registered Users", value: data ? `${data.stats.registered_customers}+` : "—", },
            ].map((stat) => (
              <div key={stat.label} className="tabular-nums">
                <p className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{stat.value}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 uppercase tracking-wide">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-18 mt-14">
        {/* ─── Popular Categories ─── */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Popular Categories</h2>
              <p className="mt-1 text-sm text-slate-500">
                12 specialized domains covering personal productivity to enterprise automation.
              </p>
            </div>
            <Link
              href="/agents"
              className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 shrink-0"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {(data?.categories || []).map((cat) => (
              <Link
                key={cat.id}
                href={`/agents?category=${cat.slug}`}
                className="card-surface card-hover flex items-center gap-3.5 p-4 group"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition">
                  <CategoryIcon name={cat.icon} className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{cat.name}</p>
                  <p className="text-xs text-slate-500">{cat.agent_count} agents</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ─── Featured Agents ─── */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-indigo-600" />
                Featured Agents
              </h2>
              <p className="mt-1 text-sm text-slate-500">Hand-picked, verified AI agents loved by teams.</p>
            </div>
            <Link href="/agents?sort=recommended" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              Explore all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="card-surface h-56 animate-pulse bg-slate-100" />
              ))}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {(data?.featured || []).map((agent) => (
                <AgentCard key={agent.id} agent={agent} />
              ))}
            </div>
          )}
        </section>

        {/* ─── Trending & Top Rated Split ─── */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <Flame className="h-5 w-5 text-amber-500" />
                Trending This Week
              </h2>
              <p className="mt-1 text-sm text-slate-500">Most viewed and subscribed agents across AgentHub.</p>
            </div>
            <Link href="/agents?sort=popular" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              See leaderboard <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.trending || []).slice(0, 3).map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        </section>

        {/* ─── Recently Added ─── */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                Recently Added
              </h2>
              <p className="mt-1 text-sm text-slate-500">Newly reviewed and approved listings from our creator community.</p>
            </div>
            <Link href="/agents?sort=recent" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              View newest <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.recent || []).slice(0, 3).map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        </section>

        {/* ─── Top-Rated ─── */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <Star className="h-5 w-5 text-amber-400 fill-amber-400" />
                Top-Rated by Customers
              </h2>
              <p className="mt-1 text-sm text-slate-500">Backed by verified purchase reviews and high retention.</p>
            </div>
            <Link href="/agents?sort=rating" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              Top rated <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.top_rated || []).slice(0, 3).map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        </section>

        {/* ─── How It Works (Dual Track) ─── */}
        <section className="grid gap-6 md:grid-cols-2">
          <div className="card-surface p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Users className="h-3.5 w-3.5" /> For Customers &amp; Businesses
            </span>
            <h3 className="mt-4 text-xl font-bold text-slate-900">Go from search to results in minutes</h3>
            <ol className="mt-5 space-y-3.5 text-sm text-slate-600">
              {[
                "Browse verified agents by task, category, pricing model, or ratings.",
                "Test output quality immediately with free Try Demo messages.",
                "Subscribe monthly/annually, buy once, or spend flexible usage credits.",
                "Track conversations, tokens, invoices, and refunds in one private dashboard.",
              ].map((text, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5">{text}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="card-surface p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <BadgeCheck className="h-3.5 w-3.5" /> For Creators &amp; Developers
            </span>
            <h3 className="mt-4 text-xl font-bold text-slate-900">Monetize your AI agents globally</h3>
            <ol className="mt-5 space-y-3.5 text-sm text-slate-600">
              {[
                "Use our structured Agent Builder to configure models, prompts, KB & tools.",
                "Set your pricing across subscriptions, one-time licenses, or pay-per-use.",
                "Pass admin quality & safety review to publish on the global storefront.",
                "Earn 85% per sale with transparent ledger reporting and weekly payouts.",
              ].map((text, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5">{text}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ─── Creator Registration CTA Banner ─── */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-8 sm:p-12 text-white relative overflow-hidden">
          <div className="absolute right-0 top-0 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-xl">
              <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                Become an AgentHub Creator
              </p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Turn your AI workflows into recurring revenue.
              </h2>
              <p className="mt-3 text-slate-300 leading-relaxed">
                Keep <strong>85% of every transaction</strong>. We handle authentication, Razorpay checkout, GST invoicing, metered AI execution, reviews, and payout reconciliation.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                href="/register?role=creator"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-sm font-bold text-slate-900 hover:bg-indigo-50 transition"
              >
                Start Publishing Free
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/creator"
                className="inline-flex items-center justify-center rounded-2xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/20 transition"
              >
                Open Creator Studio
              </Link>
            </div>
          </div>
        </section>

        {/* ─── Testimonials ─── */}
        <section>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 text-center">
            Trusted by founders, builders, and teams
          </h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="card-surface p-6 flex flex-col">
                <div className="flex gap-0.5 text-amber-400">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-amber-400" />
                  ))}
                </div>
                <p className="mt-4 text-sm text-slate-700 leading-relaxed flex-1">&ldquo;{t.quote}&rdquo;</p>
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="text-sm font-bold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ─── FAQ ─── */}
        <section id="faq" className="max-w-3xl mx-auto">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 text-center">
            Frequently Asked Questions
          </h2>
          <div className="mt-6 space-y-3">
            {FAQS.map((item, idx) => (
              <div key={item.q} className="card-surface overflow-hidden">
                <button
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="flex w-full items-center justify-between px-6 py-4 text-left font-semibold text-sm text-slate-900 hover:bg-slate-50/70 transition"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition-transform ${openFaq === idx ? "rotate-180" : ""}`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
