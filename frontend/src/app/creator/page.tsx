"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Bot,
  Edit3,
  Eye,
  Plus,
  Send,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR, statusBadgeClasses } from "@/lib/format";
import type { CreatorAgentDetail, CreatorProfile, Payout, Review } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

interface DashboardData {
  profile: CreatorProfile;
  metrics: {
    total_earnings: number;
    monthly_revenue: number;
    eligible_balance: number;
    total_paid_out: number;
    pending_payouts: number;
    total_sales: number;
    active_subscribers: number;
    agent_views: number;
    conversion_rate: number;
    avg_rating: number;
    total_agents: number;
    approved_agents: number;
    pending_agents: number;
  };
  revenue_series: { date: string; earnings_inr: number }[];
}

interface EarningEntry {
  id: string;
  entry_type: string;
  amount_inr: number;
  status: string;
  description: string;
  created_at: string;
}

type CreatorTab = "overview" | "agents" | "earnings" | "kyc" | "reviews";

export default function CreatorStudioPage() {
  const { user, loading: authLoading, refreshMe } = useAuth();
  const [tab, setTab] = useState<CreatorTab>("overview");
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [agents, setAgents] = useState<CreatorAgentDetail[]>([]);
  const [earnings, setEarnings] = useState<EarningEntry[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Payout form
  const [payoutAmt, setPayoutAmt] = useState("500");
  // KYC form
  const [kycDoc, setKycDoc] = useState("");
  const [bankAcc, setBankAcc] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [upi, setUpi] = useState("");
  const [taxId, setTaxId] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [d, a, e, p, r] = await Promise.all([
        apiFetch<DashboardData>("/creator/dashboard"),
        apiFetch<CreatorAgentDetail[]>("/creator/agents"),
        apiFetch<{ entries: EarningEntry[] }>("/creator/earnings"),
        apiFetch<Payout[]>("/creator/payouts"),
        apiFetch<Review[]>("/creator/reviews"),
      ]);
      setDash(d);
      setAgents(a);
      setEarnings(e.entries);
      setPayouts(p);
      setReviews(r);
      setUpi(d.profile.upi_id || "");
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && (user.role === "creator" || user.role === "admin")) {
      loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadAll]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleBecomeCreator = async () => {
    await apiFetch(`/auth/become-creator?display_name=${encodeURIComponent(user?.full_name || "Creator")}`, {
      method: "POST",
    });
    await refreshMe();
    await loadAll();
  };

  const handleSubmitAgent = async (id: string) => {
    await apiFetch(`/creator/agents/${id}/submit`, { method: "POST" });
    flash("Agent submitted for admin review.");
    await loadAll();
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/creator/payouts", {
        method: "POST",
        body: JSON.stringify({ amount_inr: Number(payoutAmt), notes: "Creator Studio payout request" }),
      });
      flash("Payout request submitted.");
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not request payout");
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/creator/kyc", {
        method: "POST",
        body: JSON.stringify({
          kyc_document_ref: kycDoc,
          bank_account_number: bankAcc,
          ifsc_code: ifsc,
          upi_id: upi || null,
          tax_id: taxId,
        }),
      });
      flash("KYC submitted for verification.");
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : "KYC submission failed");
    }
  };

  if (authLoading || loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading Creator Studio...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-3xl font-extrabold text-slate-900">Build &amp; Monetize AI Agents</h1>
        <p className="mt-3 text-slate-600">Keep 85% of every sale. Sign in or register as a creator to access the Agent Builder and earnings ledger.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/register?role=creator" className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white">
            Become a Creator
          </Link>
          <Link href="/login?next=/creator" className="rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-800">
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== "creator" && user.role !== "admin") {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-extrabold text-slate-900">Enable Creator Access</h1>
        <p className="mt-2 text-sm text-slate-600">Upgrade your customer account to also publish and monetize AI Agents (85% revenue share).</p>
        <button
          onClick={handleBecomeCreator}
          className="mt-6 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Activate Creator Profile
        </button>
      </div>
    );
  }

  const m = dash?.metrics;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Creator Studio
            </h1>
            {dash?.profile.kyc_status === "verified" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <BadgeCheck className="h-3.5 w-3.5" /> KYC Verified
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">{dash?.profile.display_name} · 85% creator share on every sale</p>
        </div>
        <Link
          href="/creator/agents/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" /> Publish New Agent
        </Link>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toast}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ["overview", "Overview"],
            ["agents", `My Agents (${agents.length})`],
            ["earnings", "Earnings & Payouts"],
            ["kyc", "KYC & Bank Details"],
            ["reviews", `Reviews (${reviews.length})`],
          ] as [CreatorTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === id ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && m && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total Earnings (85%)", value: formatINR(m.total_earnings), icon: Wallet, accent: "text-emerald-600" },
              { label: "Monthly Revenue", value: formatINR(m.monthly_revenue), icon: TrendingUp, accent: "text-indigo-600" },
              { label: "Total Sales", value: m.total_sales, icon: Bot, accent: "text-slate-900" },
              { label: "Active Subscribers", value: m.active_subscribers, icon: BadgeCheck, accent: "text-sky-600" },
              { label: "Agent Views", value: m.agent_views.toLocaleString("en-IN"), icon: Eye, accent: "text-slate-700" },
              { label: "Conversion Rate", value: `${m.conversion_rate}%`, icon: TrendingUp, accent: "text-violet-600" },
              { label: "Avg Rating", value: m.avg_rating > 0 ? m.avg_rating.toFixed(1) : "—", icon: Star, accent: "text-amber-500" },
              { label: "Pending Payouts", value: formatINR(m.pending_payouts), icon: Wallet, accent: "text-amber-600" },
            ].map((k) => (
              <div key={k.label} className="card-surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
                  <k.icon className={`h-4 w-4 ${k.accent}`} />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="card-surface p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">30-Day Earnings Trend (INR)</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dash?.revenue_series || []}>
                  <defs>
                    <linearGradient id="earnGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} interval={4} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip formatter={(val: number) => [formatINR(val, 2), "Earnings"]} />
                  <Area type="monotone" dataKey="earnings_inr" stroke="#4F46E5" strokeWidth={2.5} fill="url(#earnGrad)" />
                </AreaChart>
              </ResponsiveContainer>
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
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Sales</th>
                  <th className="px-5 py-3.5">Views</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-4">
                      <p className="font-bold text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500">{a.model_name} · v{a.current_version}.0</p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">{a.category.name}</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(a.status)}`}>
                        {a.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-5 py-4">{a.total_sales}</td>
                    <td className="px-5 py-4">{a.views_count}</td>
                    <td className="px-5 py-4 text-right space-x-2">
                      <Link
                        href={`/creator/agents/${a.id}/edit`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </Link>
                      {(a.status === "draft" || a.status === "rejected") && (
                        <button
                          onClick={() => handleSubmitAgent(a.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <Send className="h-3.5 w-3.5" /> Submit
                        </button>
                      )}
                      {a.status === "approved" && (
                        <Link href={`/agents/${a.slug}`} className="text-xs font-semibold text-indigo-600 hover:underline">
                          View
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "earnings" && m && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-6">
            <div className="card-surface overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4 font-bold text-slate-900">
                Creator Earnings Ledger (Immutable History)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Description</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Amount</th>
                      <th className="px-5 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {earnings.map((e) => (
                      <tr key={e.id}>
                        <td className="px-5 py-3 text-slate-800">{e.description}</td>
                        <td className="px-5 py-3 text-xs capitalize text-slate-500">{e.entry_type.replace("_", " ")}</td>
                        <td className={`px-5 py-3 font-bold ${e.amount_inr >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {e.amount_inr >= 0 ? "+" : ""}{formatINR(e.amount_inr, 2)}
                        </td>
                        <td className="px-5 py-3 text-slate-500">{formatDate(e.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <form onSubmit={handleRequestPayout} className="card-surface p-6 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Eligible Balance</p>
              <p className="text-3xl font-extrabold text-emerald-600 tabular-nums">{formatINR(m.eligible_balance, 2)}</p>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Request Amount (min ₹500)</label>
                <input
                  type="number"
                  min={500}
                  step="0.01"
                  value={payoutAmt}
                  onChange={(e) => setPayoutAmt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Request Settlement Payout
              </button>
              <p className="text-[11px] text-slate-500">
                Payouts settle weekly to your verified Razorpay Route / bank / UPI destination.
              </p>
            </form>

            <div className="card-surface p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Payout History</h3>
              <div className="space-y-2.5">
                {payouts.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs border border-slate-100 rounded-xl p-3 bg-slate-50">
                    <div>
                      <p className="font-bold text-slate-900 tabular-nums">{formatINR(p.amount_inr, 2)}</p>
                      <p className="text-slate-500">{p.destination_masked}</p>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 font-semibold capitalize ${statusBadgeClasses(p.status)}`}>
                      {p.status}
                    </span>
                  </div>
                ))}
                {payouts.length === 0 && <p className="text-xs text-slate-500">No payouts requested yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "kyc" && dash && (
        <form onSubmit={handleSubmitKyc} className="card-surface max-w-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Identity Verification &amp; Bank Details</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeClasses(dash.profile.kyc_status)}`}>
              {dash.profile.kyc_status}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Sensitive values are masked at rest. Required for marketplace settlements under payment-provider regulations.
          </p>
          {dash.profile.bank_account_masked && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <p>Bank Account: <strong className="font-mono">{dash.profile.bank_account_masked}</strong> ({dash.profile.ifsc_code})</p>
              <p>UPI ID: <strong className="font-mono">{dash.profile.upi_id || "—"}</strong></p>
              <p>PAN / Tax ID: <strong className="font-mono">{dash.profile.tax_id_masked}</strong></p>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ID Proof Ref (Aadhaar/Passport)</label>
              <input required value={kycDoc} onChange={(e) => setKycDoc(e.target.value)} placeholder="ID Reference" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">PAN / Tax ID</label>
              <input required value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="ABCDE1234F" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Bank Account Number</label>
              <input required value={bankAcc} onChange={(e) => setBankAcc(e.target.value)} placeholder="000123456789" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">IFSC Code</label>
              <input required value={ifsc} onChange={(e) => setIfsc(e.target.value)} placeholder="HDFC0001234" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">UPI ID (Optional)</label>
            <input value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="studio@okhdfcbank" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
            Submit KYC for Verification
          </button>
        </form>
      )}

      {tab === "reviews" && (
        <div className="card-surface divide-y divide-slate-100">
          {reviews.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">No reviews received yet.</p>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-slate-900">
                    {r.agent_name} <span className="text-slate-400 font-normal">· by {r.reviewer_name}</span>
                  </p>
                  <span className="text-xs text-slate-400">{formatDate(r.created_at)}</span>
                </div>
                <div className="mt-1 flex gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
                  ))}
                </div>
                <p className="mt-2 text-sm text-slate-700">{r.comment}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
