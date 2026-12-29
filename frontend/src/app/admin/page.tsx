"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ShieldAlert,
  ShieldCheck,
  Star,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, getAccessToken, getApiBase } from "@/lib/api";
import { formatDate, formatDateTime, formatINR, statusBadgeClasses } from "@/lib/format";
import type { AuditLog, Category, LedgerEntry, Payment, Payout, Refund, Review, Subscription, User } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

interface OverviewData {
  kpis: Record<string, number>;
  economics: Record<string, number>;
  trend: { date: string; gmv: number; commission: number }[];
  category_stats: { category: string; agents: number; sales: number }[];
}

interface AdminAgent {
  id: string;
  name: string;
  slug: string;
  brand_color: string;
  category: string;
  creator_name: string;
  creator_kyc: string;
  model_name: string;
  monthly_price: number;
  is_free: boolean;
  status: string;
  is_featured: boolean;
  safety_disclaimer?: string | null;
  short_description: string;
  total_sales: number;
  created_at: string;
}

interface AdminCreator {
  id: string;
  email: string;
  display_name: string;
  kyc_status: string;
  bank_account_masked?: string | null;
  upi_id?: string | null;
  agents_count: number;
  total_sales: number;
}

type AdminTab =
  | "overview"
  | "agents"
  | "users"
  | "creators"
  | "categories"
  | "ledger"
  | "commissions"
  | "payouts"
  | "refunds"
  | "subscriptions"
  | "reviews"
  | "audit";

export default function AdminConsolePage() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [agents, setAgents] = useState<AdminAgent[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [creators, setCreators] = useState<AdminCreator[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Commission settings form
  const [commRate, setCommRate] = useState("15");
  const [feeRate, setFeeRate] = useState("2");
  const [taxRate, setTaxRate] = useState("18");
  const [minPayout, setMinPayout] = useState("500");

  // New category form
  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ag, us, cr, ca, pa, le, po, rf, sb, rv, au] = await Promise.all([
        apiFetch<OverviewData>("/admin/overview"),
        apiFetch<AdminAgent[]>("/admin/agents"),
        apiFetch<User[]>("/admin/users"),
        apiFetch<AdminCreator[]>("/admin/creators"),
        apiFetch<Category[]>("/marketplace/categories", { skipAuth: true }),
        apiFetch<Payment[]>("/admin/payments"),
        apiFetch<LedgerEntry[]>("/admin/ledger"),
        apiFetch<Payout[]>("/admin/payouts"),
        apiFetch<Refund[]>("/admin/refunds"),
        apiFetch<Subscription[]>("/admin/subscriptions"),
        apiFetch<Review[]>("/admin/reviews"),
        apiFetch<AuditLog[]>("/admin/audit-logs"),
      ]);
      setOverview(ov);
      setAgents(ag);
      setUsers(us);
      setCreators(cr);
      setCategories(ca);
      setPayments(pa);
      setLedger(le);
      setPayouts(po);
      setRefunds(rf);
      setSubs(sb);
      setReviews(rv);
      setAuditLogs(au);
      setCommRate(String(Math.round(ov.economics.default_commission_rate * 10000) / 100));
      setFeeRate(String(Math.round(ov.economics.processing_fee_rate * 10000) / 100));
      setTaxRate(String(Math.round(ov.economics.tax_rate * 10000) / 100));
      setMinPayout(String(ov.economics.min_payout_amount_inr));
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") loadAll();
    else if (!authLoading) setLoading(false);
  }, [user, authLoading, loadAll]);

  const handleAgentDecision = async (id: string, decision: string, reason?: string) => {
    await apiFetch(`/admin/agents/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reason }),
    });
    flash(`Agent action '${decision}' applied.`);
    await loadAll();
  };

  const handleKyc = async (id: string, decision: "verify" | "reject") => {
    await apiFetch(`/admin/creators/${id}/kyc?decision=${decision}`, { method: "POST" });
    flash(`Creator KYC marked ${decision}.`);
    await loadAll();
  };

  const handleToggleUser = async (id: string) => {
    await apiFetch(`/admin/users/${id}/toggle-active`, { method: "POST" });
    flash("User status updated.");
    await loadAll();
  };

  const handlePayoutDecision = async (id: string, decision: "complete" | "reject") => {
    await apiFetch(`/admin/payouts/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, notes: `Processed via Admin Console` }),
    });
    flash(`Payout ${decision}.`);
    await loadAll();
  };

  const handleRefundDecision = async (id: string, decision: "approve" | "reject") => {
    await apiFetch(`/admin/refunds/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, admin_notes: `Reviewed by ${user?.full_name}` }),
    });
    flash(`Refund ${decision}. Ledger updated automatically.`);
    await loadAll();
  };

  const handleToggleReview = async (id: string) => {
    await apiFetch(`/admin/reviews/${id}/toggle-hidden`, { method: "POST" });
    flash("Review visibility updated.");
    await loadAll();
  };

  const handleSaveEconomics = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/admin/settings/economics", {
      method: "PUT",
      body: JSON.stringify({
        default_commission_rate: Number(commRate) / 100,
        processing_fee_rate: Number(feeRate) / 100,
        tax_rate: Number(taxRate) / 100,
        min_payout_amount_inr: Number(minPayout),
      }),
    });
    flash("Platform commission & tax settings saved.");
    await loadAll();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/admin/categories", {
      method: "POST",
      body: JSON.stringify({
        name: catName,
        slug: catSlug || catName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        icon: "Sparkles",
        sort_order: categories.length + 1,
      }),
    });
    setCatName("");
    setCatSlug("");
    flash("Category created.");
    await loadAll();
  };

  const handleExportCsv = async () => {
    const token = getAccessToken();
    const res = await fetch(`${getApiBase()}/admin/ledger/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "agenthub_ledger.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading Admin Console...</div>;
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <ShieldAlert className="h-12 w-12 mx-auto text-rose-500" />
        <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Administrator Access Required</h1>
        <p className="mt-2 text-sm text-slate-500">Only authorised administrators can access the marketplace control plane.</p>
        <Link href="/login?next=/admin" className="mt-6 inline-block rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white">
          Sign In as Admin
        </Link>
      </div>
    );
  }

  const k = overview?.kpis || {};
  const tabs: [AdminTab, string][] = [
    ["overview", "Overview"],
    ["agents", `Agents (${k.pending_agents || 0} pending)`],
    ["creators", `Creators (${k.pending_kyc || 0} KYC)`],
    ["users", "Users"],
    ["ledger", "Ledger & Payments"],
    ["commissions", "Commissions"],
    ["payouts", `Payouts (${k.pending_payouts || 0})`],
    ["refunds", `Refunds (${k.pending_refunds || 0})`],
    ["subscriptions", "Subscriptions"],
    ["categories", "Categories"],
    ["reviews", "Reviews"],
    ["audit", "Security & Audit"],
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <ShieldCheck className="h-7 w-7 text-indigo-600" />
            Admin Control Console
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Moderation, KYC verification, immutable financial ledger, commission rules, and security audit logs.
          </p>
        </div>
        <button
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" /> Export Ledger CSV
        </button>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toast}
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === id ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && overview && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            {[
              { label: "Total GMV (incl. GST)", value: formatINR(k.gmv_inr), sub: `${k.active_subscriptions} active subs` },
              { label: "Commission Revenue (15%)", value: formatINR(k.commission_revenue_inr), sub: "Recorded marketplace fee" },
              { label: "Creator Share (85%)", value: formatINR(k.creator_earnings_inr), sub: `${k.total_creators} creators` },
              { label: "Pending Actions", value: (k.pending_agents || 0) + (k.pending_refunds || 0) + (k.pending_payouts || 0), sub: `${k.pending_agents} agents · ${k.pending_refunds} refunds · ${k.pending_payouts} payouts` },
              { label: "Approved Agents", value: `${k.approved_agents} / ${k.total_agents}`, sub: "Published catalog" },
              { label: "Registered Users", value: k.total_users, sub: "All roles" },
              { label: "AI Executions", value: k.total_executions, sub: "Metered runs" },
              { label: "Total Refunded", value: formatINR(k.total_refunded_inr), sub: "Processed reversals" },
            ].map((card) => (
              <div key={card.label} className="card-surface p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{card.label}</p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900">{card.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card-surface p-6">
              <h2 className="text-base font-bold text-slate-900 mb-4">GMV &amp; Commission Trend (30 Days)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={5} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(val: number) => formatINR(val, 2)} />
                    <Area type="monotone" dataKey="gmv" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.15} name="GMV" />
                    <Area type="monotone" dataKey="commission" stroke="#059669" fill="#059669" fillOpacity={0.2} name="Commission" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-surface p-6">
              <h2 className="text-base font-bold text-slate-900 mb-4">Sales by Category</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.category_stats.slice(0, 7)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="category" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="sales" fill="#4F46E5" radius={[6, 6, 0, 0]} name="Sales" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "agents" && (
        <div className="card-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Agent</th>
                  <th className="px-5 py-3.5">Creator</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-4">
                      <p className="font-bold text-slate-900">
                        {a.name}{" "}
                        {a.is_featured && (
                          <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                            Featured
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-1">{a.short_description}</p>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">
                      {a.creator_name}
                      <span className="block text-slate-400">KYC: {a.creator_kyc}</span>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">{a.category}</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(a.status)}`}>
                        {a.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right space-x-1.5 whitespace-nowrap">
                      {a.status !== "approved" && (
                        <button
                          onClick={() => handleAgentDecision(a.id, "approve")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                      )}
                      {a.status === "pending_review" && (
                        <button
                          onClick={() => handleAgentDecision(a.id, "reject", "Needs clearer usage scope and safety rules.")}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      )}
                      {a.status === "approved" && (
                        <>
                          <button
                            onClick={() => handleAgentDecision(a.id, a.is_featured ? "unfeature" : "feature")}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
                          >
                            <Star className="h-3 w-3" /> {a.is_featured ? "Unfeature" : "Feature"}
                          </button>
                          <button
                            onClick={() => handleAgentDecision(a.id, "suspend", "Temporarily suspended by admin")}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600"
                          >
                            Suspend
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "creators" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Studio</th>
                <th className="px-5 py-3.5">Payout Destination</th>
                <th className="px-5 py-3.5">Agents / Sales</th>
                <th className="px-5 py-3.5">KYC</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {creators.map((c) => (
                <tr key={c.id}>
                  <td className="px-5 py-3.5">
                    <p className="font-bold text-slate-900">{c.display_name}</p>
                    <p className="text-xs text-slate-500">{c.email}</p>
                  </td>
                  <td className="px-5 py-3.5 text-xs font-mono text-slate-600">
                    {c.upi_id || c.bank_account_masked || "Not submitted"}
                  </td>
                  <td className="px-5 py-3.5 text-xs tabular-nums">
                    {c.agents_count} agents · {c.total_sales} sales
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(c.kyc_status)}`}>
                      {c.kyc_status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right space-x-2">
                    <button onClick={() => handleKyc(c.id, "verify")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                      Verify
                    </button>
                    <button onClick={() => handleKyc(c.id, "reject")} className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600">
                      Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "users" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Credits</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3.5">
                    <p className="font-bold text-slate-900">{u.full_name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-5 py-3.5 uppercase text-xs font-semibold text-slate-600">{u.role}</td>
                  <td className="px-5 py-3.5 tabular-nums">{u.credit_balance}</td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${u.is_active ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"}`}>
                      {u.is_active ? "Active" : "Suspended"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {u.id !== user.id && (
                      <button
                        onClick={() => handleToggleUser(u.id)}
                        className="text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        {u.is_active ? "Suspend" : "Restore"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "ledger" && (
        <div className="space-y-6">
          <div className="card-surface overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Immutable Financial Ledger ({ledger.length} entries)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Direction</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {ledger.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 font-semibold capitalize text-slate-800">{e.entry_type.replace(/_/g, " ")}</td>
                      <td className="px-4 py-2.5 uppercase font-bold">
                        <span className={e.direction === "credit" ? "text-emerald-600" : "text-rose-600"}>{e.direction}</span>
                      </td>
                      <td className="px-4 py-2.5 font-bold">{formatINR(e.amount_inr, 2)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{e.description}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-400">{e.reference_id || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-500">{formatDateTime(e.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card-surface overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 font-bold text-slate-900">Payments ({payments.length})</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Gross</th>
                    <th className="px-4 py-3">Tax</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-mono">{p.invoice_number || "—"}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{p.agent_name}</td>
                      <td className="px-4 py-2.5 font-bold">{formatINR(p.gross_amount_inr, 2)}</td>
                      <td className="px-4 py-2.5 text-slate-500">{formatINR(p.tax_inr, 2)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full border px-2 py-0.5 font-semibold capitalize ${statusBadgeClasses(p.status)}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{formatDate(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "commissions" && (
        <form onSubmit={handleSaveEconomics} className="card-surface max-w-lg p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Marketplace Economics &amp; Commission</h2>
          <p className="text-xs text-slate-500">Applies globally to new transactions (unless overridden by category or creator).</p>
          <div className="grid grid-cols-2 gap-4 tabular-nums">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Commission Rate (%)</label>
              <input type="number" step="0.5" min={0} max={50} value={commRate} onChange={(e) => setCommRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Processing Fee (%)</label>
              <input type="number" step="0.1" min={0} max={10} value={feeRate} onChange={(e) => setFeeRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">GST / Tax Rate (%)</label>
              <input type="number" step="0.5" min={0} max={30} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Min Payout (₹)</label>
              <input type="number" min={100} value={minPayout} onChange={(e) => setMinPayout(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="rounded-xl bg-indigo-50 p-3 text-xs text-indigo-800">
            Preview on ₹1,000 base: Creator gets <strong>{formatINR(1000 * (1 - Number(commRate) / 100), 2)}</strong> · Marketplace gets <strong>{formatINR(1000 * (Number(commRate) / 100), 2)}</strong>.
          </div>
          <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">
            Save Configuration
          </button>
        </form>
      )}

      {tab === "payouts" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Destination</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {payouts.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3.5 font-bold">{formatINR(p.amount_inr, 2)}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{p.destination_masked}</td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(p.status)}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">{formatDate(p.created_at)}</td>
                  <td className="px-5 py-3.5 text-right space-x-2">
                    {p.status === "requested" && (
                      <>
                        <button onClick={() => handlePayoutDecision(p.id, "complete")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                          Settle
                        </button>
                        <button onClick={() => handlePayoutDecision(p.id, "reject")} className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600">
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "refunds" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3.5">User / Agent</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Reason</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {refunds.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3.5">
                    <p className="font-bold text-slate-900">{r.agent_name}</p>
                    <p className="text-xs text-slate-500">{r.user_email}</p>
                  </td>
                  <td className="px-5 py-3.5 font-bold tabular-nums">{formatINR(r.amount_inr, 2)}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs">{r.reason}</td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(r.status)}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right space-x-2">
                    {r.status === "requested" && (
                      <>
                        <button onClick={() => handleRefundDecision(r.id, "approve")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                          Approve &amp; Reverse
                        </button>
                        <button onClick={() => handleRefundDecision(r.id, "reject")} className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600">
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "subscriptions" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Agent</th>
                <th className="px-5 py-3.5">Plan</th>
                <th className="px-5 py-3.5">Price</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Renews</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {subs.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3.5 font-bold text-slate-900">{s.agent_name}</td>
                  <td className="px-5 py-3.5 capitalize">{s.plan_type}</td>
                  <td className="px-5 py-3.5">{formatINR(s.price_inr)}</td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(s.status)}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">{formatDate(s.current_period_end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "categories" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 card-surface divide-y divide-slate-100">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div>
                  <p className="font-bold text-slate-900">{c.name}</p>
                  <p className="text-xs text-slate-500 font-mono">{c.slug}</p>
                </div>
                <span className="text-xs font-semibold text-slate-600">{c.agent_count} agents</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleCreateCategory} className="lg:col-span-4 card-surface p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Add Category</h3>
            <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <input value={catSlug} onChange={(e) => setCatSlug(e.target.value)} placeholder="slug (optional)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono" />
            <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2 text-sm font-semibold text-white">
              Create Category
            </button>
          </form>
        </div>
      )}

      {tab === "reviews" && (
        <div className="card-surface divide-y divide-slate-100">
          {reviews.map((r) => (
            <div key={r.id} className="flex flex-wrap items-start justify-between gap-4 p-5 text-sm">
              <div>
                <p className="font-bold text-slate-900">
                  {r.agent_name} <span className="text-slate-400 font-normal">· {r.reviewer_name} ({r.rating}★)</span>
                </p>
                <p className="text-slate-600 mt-1">{r.comment}</p>
              </div>
              <button
                onClick={() => handleToggleReview(r.id)}
                className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {r.is_hidden ? "Unhide" : "Hide"}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === "audit" && (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{a.action}</td>
                  <td className="px-4 py-2.5 text-slate-600">{a.actor_email || "system"} ({a.actor_role || "—"})</td>
                  <td className="px-4 py-2.5 text-slate-500">{a.entity_type}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 font-semibold uppercase text-[10px] ${
                      a.severity === "warning" ? "bg-amber-50 text-amber-700" : a.severity === "critical" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"
                    }`}>
                      {a.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">{formatDateTime(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
