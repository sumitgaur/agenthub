"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  Bookmark,
  Coins,
  CreditCard,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Printer,
  RotateCcw,
  User as UserIcon,
  Layers,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatINR, statusBadgeClasses } from "@/lib/format";
import type {
  AgentCard as AgentCardType,
  CheckoutOrder,
  Conversation,
  Execution,
  Payment,
  Purchase,
  Refund,
  Subscription,
} from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { AgentCard } from "@/components/AgentCard";
import { CheckoutModal } from "@/components/CheckoutModal";

type TabId =
  | "overview"
  | "subscriptions"
  | "purchases"
  | "credits"
  | "saved"
  | "conversations"
  | "usage"
  | "billing"
  | "profile";

interface CreditPack {
  credits: number;
  price_inr: string;
  per_credit_inr: string;
  badge?: string | null;
}

function DashboardContent() {
  const { user, loading: authLoading, refreshMe } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const initialTab = (params.get("tab") as TabId) || "overview";

  const [tab, setTab] = useState<TabId>(initialTab);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [saved, setSaved] = useState<AgentCardType[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [creditPacks, setCreditPacks] = useState<CreditPack[]>([]);
  const [loading, setLoading] = useState(true);

  const [checkoutOrder, setCheckoutOrder] = useState<CheckoutOrder | null>(null);
  const [invoicePayment, setInvoicePayment] = useState<Payment | null>(null);
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [fullName, setFullName] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const t = params.get("tab") as TabId | null;
    if (t) setTab(t);
  }, [params]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [s, pur, pay, ref, sv, conv, ex, packs] = await Promise.all([
        apiFetch<Subscription[]>("/payments/my-subscriptions"),
        apiFetch<Purchase[]>("/payments/my-purchases"),
        apiFetch<Payment[]>("/payments/my-payments"),
        apiFetch<Refund[]>("/payments/my-refunds"),
        apiFetch<AgentCardType[]>("/marketplace/saved"),
        apiFetch<Conversation[]>("/chat/conversations"),
        apiFetch<Execution[]>("/chat/executions"),
        apiFetch<CreditPack[]>("/payments/credit-packs", { skipAuth: true }),
      ]);
      setSubs(s);
      setPurchases(pur);
      setPayments(pay);
      setRefunds(ref);
      setSaved(sv);
      setConversations(conv);
      setExecutions(ex);
      setCreditPacks(packs);
      setFullName(user.full_name);
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login?next=/dashboard");
      return;
    }
    if (user) loadAll();
  }, [authLoading, user, router, loadAll]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleCancelSub = async (id: string) => {
    await apiFetch(`/payments/subscriptions/${id}/cancel`, { method: "POST" });
    flash("Subscription canceled.");
    await loadAll();
  };

  const handleBuyCredits = async (packSize: number) => {
    const order = await apiFetch<CheckoutOrder>("/payments/orders", {
      method: "POST",
      body: JSON.stringify({ plan_type: "credits_pack", credits_pack_size: packSize }),
    });
    setCheckoutOrder(order);
  };

  const handleRequestRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundPayment) return;
    try {
      await apiFetch("/payments/refunds", {
        method: "POST",
        body: JSON.stringify({ payment_id: refundPayment.id, reason: refundReason }),
      });
      setRefundPayment(null);
      setRefundReason("");
      flash("Refund request submitted for admin review.");
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not request refund");
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/auth/me", { method: "PATCH", body: JSON.stringify({ full_name: fullName }) });
    await refreshMe();
    flash("Profile updated.");
  };

  if (authLoading || !user) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading dashboard...</div>;
  }

  const activeSubs = subs.filter((s) => s.status === "active");

  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "subscriptions", label: "Subscriptions", icon: Layers },
    { id: "purchases", label: "Purchases", icon: CreditCard },
    { id: "credits", label: "Credits", icon: Coins },
    { id: "saved", label: "Saved", icon: Bookmark },
    { id: "conversations", label: "Chats", icon: MessageSquare },
    { id: "usage", label: "Usage Log", icon: Activity },
    { id: "billing", label: "Billing & Invoices", icon: FileText },
    { id: "profile", label: "Profile", icon: UserIcon },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Welcome, {user.full_name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your AI agents, subscriptions, usage credits, conversations, and invoices.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setTab("credits")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-sm font-bold text-amber-800 tabular-nums"
          >
            <Coins className="h-4 w-4 text-amber-600" />
            {user.credit_balance} Credits
          </button>
          <Link
            href="/agents"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Browse Agents
          </Link>
        </div>
      </div>

      {toast && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toast}
        </div>
      )}

      {/* Horizontal Scrollable Tabs */}
      <div className="mt-6 flex gap-1.5 overflow-x-auto pb-2 no-print">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="card-surface h-64 animate-pulse bg-slate-100" />
        ) : (
          <>
            {tab === "overview" && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Active Subscriptions", value: activeSubs.length },
                    { label: "Usage Credits", value: user.credit_balance },
                    { label: "Total Executions", value: executions.length },
                    { label: "Saved Agents", value: saved.length },
                  ].map((k) => (
                    <div key={k.label} className="card-surface p-5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
                      <p className="mt-2 text-3xl font-extrabold text-slate-900 tabular-nums">{k.value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="card-surface p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-bold text-slate-900">Active Agents</h2>
                      <button onClick={() => setTab("subscriptions")} className="text-xs font-semibold text-indigo-600">
                        View all
                      </button>
                    </div>
                    {activeSubs.length === 0 ? (
                      <p className="text-sm text-slate-500">No active subscriptions yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {activeSubs.slice(0, 4).map((s) => (
                          <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                            <div>
                              <p className="text-sm font-bold text-slate-900">{s.agent_name}</p>
                              <p className="text-xs text-slate-500 capitalize">{s.plan_type} · Renews {formatDate(s.current_period_end)}</p>
                            </div>
                            <Link
                              href={`/chat/${s.agent_slug}`}
                              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                            >
                              Open Chat
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="card-surface p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-bold text-slate-900">Recent Conversations</h2>
                      <button onClick={() => setTab("conversations")} className="text-xs font-semibold text-indigo-600">
                        View all
                      </button>
                    </div>
                    {conversations.length === 0 ? (
                      <p className="text-sm text-slate-500">Start chatting with any agent to see history here.</p>
                    ) : (
                      <div className="space-y-3">
                        {conversations.slice(0, 4).map((c) => (
                          <Link
                            key={c.id}
                            href={`/chat/${c.agent_slug}?conv=${c.id}`}
                            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3.5 hover:border-indigo-200 transition"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">{c.title}</p>
                              <p className="text-xs text-slate-500">{c.agent_name} · {c.message_count} messages</p>
                            </div>
                            <span className="text-[11px] text-slate-400 shrink-0 ml-2">{formatDate(c.updated_at)}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === "subscriptions" && (
              <div className="card-surface overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">Agent</th>
                        <th className="px-5 py-3.5">Plan</th>
                        <th className="px-5 py-3.5">Price</th>
                        <th className="px-5 py-3.5">Status</th>
                        <th className="px-5 py-3.5">Period End</th>
                        <th className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subs.map((s) => (
                        <tr key={s.id}>
                          <td className="px-5 py-4 font-bold text-slate-900">{s.agent_name}</td>
                          <td className="px-5 py-4 capitalize">{s.plan_type}</td>
                          <td className="px-5 py-4 tabular-nums">{formatINR(s.price_inr)}</td>
                          <td className="px-5 py-4">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClasses(s.status)}`}>
                              {s.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-slate-500">{formatDate(s.current_period_end)}</td>
                          <td className="px-5 py-4 text-right space-x-2">
                            {s.agent_slug && (
                              <Link href={`/chat/${s.agent_slug}`} className="text-xs font-semibold text-indigo-600 hover:underline">
                                Chat
                              </Link>
                            )}
                            {s.status === "active" && (
                              <button
                                onClick={() => handleCancelSub(s.id)}
                                className="text-xs font-semibold text-rose-600 hover:underline"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {subs.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                            No subscriptions yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === "purchases" && (
              <div className="card-surface overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">Item</th>
                        <th className="px-5 py-3.5">Type</th>
                        <th className="px-5 py-3.5">Amount</th>
                        <th className="px-5 py-3.5">Credits</th>
                        <th className="px-5 py-3.5">Status</th>
                        <th className="px-5 py-3.5">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchases.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-4 font-bold text-slate-900">{p.agent_name}</td>
                          <td className="px-5 py-4 capitalize">{p.purchase_type.replace("_", " ")}</td>
                          <td className="px-5 py-4 tabular-nums">{formatINR(p.amount_inr)}</td>
                          <td className="px-5 py-4 tabular-nums">{p.credits_granted || "—"}</td>
                          <td className="px-5 py-4">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClasses(p.status)}`}>
                              {p.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-slate-500">{formatDate(p.created_at)}</td>
                        </tr>
                      ))}
                      {purchases.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                            No one-time or credits purchases yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === "credits" && (
              <div className="space-y-6">
                <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">Available Usage Credits</p>
                    <p className="mt-1 text-4xl font-extrabold tabular-nums">{user.credit_balance} Credits</p>
                    <p className="mt-1 text-xs text-indigo-100">Spend credits flexibly on any credit-enabled agent without a monthly commitment.</p>
                  </div>
                </div>
                <div className="grid gap-5 md:grid-cols-3">
                  {creditPacks.map((pack) => (
                    <div key={pack.credits} className="card-surface p-6 flex flex-col justify-between">
                      <div>
                        {pack.badge && (
                          <span className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 mb-3">
                            {pack.badge}
                          </span>
                        )}
                        <h3 className="text-2xl font-extrabold text-slate-900 tabular-nums">{pack.credits} Credits</h3>
                        <p className="mt-1 text-xs text-slate-500">₹{pack.per_credit_inr} per credit (+ 18% GST)</p>
                        <p className="mt-4 text-3xl font-extrabold text-indigo-600 tabular-nums">{formatINR(pack.price_inr)}</p>
                      </div>
                      <button
                        onClick={() => handleBuyCredits(pack.credits)}
                        className="mt-6 w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
                      >
                        Top Up Pack
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === "saved" && (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {saved.length === 0 ? (
                  <div className="card-surface col-span-full p-10 text-center text-sm text-slate-500">
                    You haven&apos;t saved any favourite agents yet.
                  </div>
                ) : (
                  saved.map((a) => <AgentCard key={a.id} agent={a} />)
                )}
              </div>
            )}

            {tab === "conversations" && (
              <div className="card-surface divide-y divide-slate-100">
                {conversations.length === 0 ? (
                  <p className="p-10 text-center text-sm text-slate-500">No conversations yet.</p>
                ) : (
                  conversations.map((c) => (
                    <Link
                      key={c.id}
                      href={`/chat/${c.agent_slug}?conv=${c.id}`}
                      className="flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{c.title}</p>
                        <p className="text-xs text-slate-500">
                          {c.agent_name} · {c.message_count} messages {c.is_demo ? "· Demo" : ""}
                        </p>
                      </div>
                      <span className="text-xs text-slate-400 shrink-0">{formatDateTime(c.updated_at)}</span>
                    </Link>
                  ))
                )}
              </div>
            )}

            {tab === "usage" && (
              <div className="card-surface overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">Agent</th>
                        <th className="px-5 py-3.5">Model</th>
                        <th className="px-5 py-3.5">Tokens (In/Out)</th>
                        <th className="px-5 py-3.5">Credits</th>
                        <th className="px-5 py-3.5">Est. Cost</th>
                        <th className="px-5 py-3.5">Status</th>
                        <th className="px-5 py-3.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {executions.map((ex) => (
                        <tr key={ex.id}>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">{ex.agent_name}</td>
                          <td className="px-5 py-3.5 text-slate-600">{ex.model_used}</td>
                          <td className="px-5 py-3.5 text-slate-600">
                            {ex.input_tokens} / {ex.output_tokens}
                          </td>
                          <td className="px-5 py-3.5">{ex.credits_charged}</td>
                          <td className="px-5 py-3.5">₹{parseFloat(ex.estimated_cost_inr).toFixed(4)}</td>
                          <td className="px-5 py-3.5">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(ex.status)}`}>
                              {ex.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-slate-500">{formatDateTime(ex.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === "billing" && (
              <div className="space-y-6">
                <div className="card-surface overflow-hidden">
                  <div className="border-b border-slate-100 px-5 py-4 font-bold text-slate-900">
                    Payments &amp; Invoices
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3.5">Invoice</th>
                          <th className="px-5 py-3.5">Description</th>
                          <th className="px-5 py-3.5">Gross (incl. GST)</th>
                          <th className="px-5 py-3.5">Status</th>
                          <th className="px-5 py-3.5">Date</th>
                          <th className="px-5 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                              {p.invoice_number || "—"}
                            </td>
                            <td className="px-5 py-3.5 font-medium text-slate-900">{p.agent_name}</td>
                            <td className="px-5 py-3.5 font-bold">{formatINR(p.gross_amount_inr, 2)}</td>
                            <td className="px-5 py-3.5">
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(p.status)}`}>
                                {p.status}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-slate-500">{formatDate(p.created_at)}</td>
                            <td className="px-5 py-3.5 text-right space-x-3">
                              {p.invoice_number && (
                                <button
                                  onClick={() => setInvoicePayment(p)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                                >
                                  <Printer className="h-3.5 w-3.5" /> Invoice
                                </button>
                              )}
                              {p.status === "captured" && (
                                <button
                                  onClick={() => setRefundPayment(p)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" /> Refund
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {refunds.length > 0 && (
                  <div className="card-surface p-5">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">My Refund Requests</h3>
                    <div className="space-y-2.5">
                      {refunds.map((r) => (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
                          <div>
                            <p className="font-semibold text-slate-900">{r.agent_name} — {formatINR(r.amount_inr, 2)}</p>
                            <p className="text-xs text-slate-500">{r.reason}</p>
                          </div>
                          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClasses(r.status)}`}>
                            {r.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "profile" && (
              <form onSubmit={handleUpdateProfile} className="card-surface max-w-lg p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900">Account Profile</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Role</label>
                  <input
                    type="text"
                    disabled
                    value={user.role.toUpperCase()}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                  />
                </div>
                <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                  Save Changes
                </button>
              </form>
            )}
          </>
        )}
      </div>

      {/* Checkout Modal for Credits */}
      {checkoutOrder && (
        <CheckoutModal
          order={checkoutOrder}
          onClose={() => setCheckoutOrder(null)}
          onSuccess={async () => {
            await refreshMe();
            await loadAll();
            flash("Credits added to your balance!");
          }}
        />
      )}

      {/* Refund Request Modal */}
      {refundPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleRequestRefund} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Request Refund</h3>
            <p className="text-xs text-slate-500">
              Invoice {refundPayment.invoice_number} · {formatINR(refundPayment.gross_amount_inr, 2)}
            </p>
            <textarea
              required
              minLength={10}
              rows={4}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Briefly explain why you are requesting a refund..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundPayment(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Invoice Modal */}
      {invoicePayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-2xl">
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div>
                <p className="text-xl font-extrabold text-indigo-600">AgentHub</p>
                <p className="text-xs text-slate-500">Tax Invoice (India GST)</p>
              </div>
              <div className="text-right font-mono text-xs">
                <p className="font-bold text-slate-900">{invoicePayment.invoice_number}</p>
                <p className="text-slate-500">{formatDate(invoicePayment.created_at)}</p>
              </div>
            </div>
            <div className="mt-5 text-sm space-y-2 tabular-nums">
              <p><span className="text-slate-500">Billed to:</span> <strong>{user.full_name}</strong> ({user.email})</p>
              <p><span className="text-slate-500">Item:</span> {invoicePayment.agent_name}</p>
              <p><span className="text-slate-500">Payment Ref:</span> <span className="font-mono text-xs">{invoicePayment.provider_payment_id}</span></p>
              <div className="border-t border-slate-200 pt-3 mt-4 space-y-1.5">
                <div className="flex justify-between">
                  <span>Taxable Value</span>
                  <span>{formatINR(parseFloat(invoicePayment.gross_amount_inr) - parseFloat(invoicePayment.tax_inr), 2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>GST (18%)</span>
                  <span>{formatINR(invoicePayment.tax_inr, 2)}</span>
                </div>
                <div className="flex justify-between font-bold text-base border-t border-slate-200 pt-2">
                  <span>Total Paid</span>
                  <span>{formatINR(invoicePayment.gross_amount_inr, 2)}</span>
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2 no-print">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print / Save PDF
              </button>
              <button
                onClick={() => setInvoicePayment(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
