"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Check,
  Cpu,
  MessageSquare,
  ShieldAlert,
  Star,
  Wrench,
  BookOpen,
  Eye,
  ShoppingBag,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import type { AgentDetail, CheckoutOrder, Review } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { CheckoutModal } from "@/components/CheckoutModal";

type PlanOption = {
  key: "monthly" | "annual" | "one_time" | "pay_per_use";
  label: string;
  price: number;
  suffix: string;
  badge?: string;
};

export default function AgentDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { user, refreshMe } = useAuth();

  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<PlanOption["key"] | null>(null);
  const [checkoutOrder, setCheckoutOrder] = useState<CheckoutOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Review form
  const [rating, setRating] = useState(5);
  const [revTitle, setRevTitle] = useState("");
  const [revComment, setRevComment] = useState("");
  const [submittingRev, setSubmittingRev] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const a = await apiFetch<AgentDetail>(`/marketplace/agents/${slug}`);
      setAgent(a);
      const revs = await apiFetch<Review[]>(`/marketplace/agents/${a.id}/reviews`, { skipAuth: true });
      setReviews(revs);
      if (parseFloat(a.monthly_price) > 0) setSelectedPlan("monthly");
      else if (parseFloat(a.annual_price) > 0) setSelectedPlan("annual");
      else if (parseFloat(a.one_time_price) > 0) setSelectedPlan("one_time");
      else if (parseFloat(a.pay_per_use_price) > 0) setSelectedPlan("pay_per_use");
    } catch {
      setAgent(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="card-surface h-96 animate-pulse bg-slate-100" />
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Agent not found</h1>
        <p className="mt-2 text-sm text-slate-500">This listing may be unpublished or removed.</p>
        <Link href="/agents" className="mt-6 inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">
          Back to Marketplace
        </Link>
      </div>
    );
  }

  const plans: PlanOption[] = [];
  if (parseFloat(agent.monthly_price) > 0) {
    plans.push({ key: "monthly", label: "Monthly Plan", price: parseFloat(agent.monthly_price), suffix: "/month" });
  }
  if (parseFloat(agent.annual_price) > 0) {
    plans.push({
      key: "annual",
      label: "Annual Plan",
      price: parseFloat(agent.annual_price),
      suffix: "/year",
      badge: "Save 20%",
    });
  }
  if (parseFloat(agent.one_time_price) > 0) {
    plans.push({ key: "one_time", label: "One-Time License", price: parseFloat(agent.one_time_price), suffix: "once" });
  }
  if (parseFloat(agent.pay_per_use_price) > 0) {
    plans.push({
      key: "pay_per_use",
      label: "Pay-Per-Use (10 runs)",
      price: parseFloat(agent.pay_per_use_price) * 10,
      suffix: "bundle",
    });
  }

  const handleToggleSave = async () => {
    if (!user) return router.push(`/login?next=/agents/${agent.slug}`);
    const res = await apiFetch<{ saved: boolean }>(`/marketplace/agents/${agent.id}/save`, { method: "POST" });
    setAgent({ ...agent, is_saved: res.saved });
  };

  const handleStartCheckout = async () => {
    if (!user) return router.push(`/login?next=/agents/${agent.slug}`);
    if (!selectedPlan) return;
    setBusy(true);
    setNotice(null);
    try {
      const order = await apiFetch<CheckoutOrder>("/payments/orders", {
        method: "POST",
        body: JSON.stringify({ agent_id: agent.id, plan_type: selectedPlan }),
      });
      setCheckoutOrder(order);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not start checkout");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return router.push(`/login?next=/agents/${agent.slug}`);
    setSubmittingRev(true);
    try {
      await apiFetch(`/marketplace/agents/${agent.id}/reviews`, {
        method: "POST",
        body: JSON.stringify({ rating, title: revTitle, comment: revComment }),
      });
      setRevTitle("");
      setRevComment("");
      setNotice("Thank you! Your review has been published.");
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setSubmittingRev(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/agents" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600 mb-6">
        <ArrowLeft className="h-4 w-4" /> Back to marketplace
      </Link>

      {notice && (
        <div className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
          {notice}
        </div>
      )}

      {/* Mandatory Healthcare Safety Banner */}
      {agent.safety_disclaimer && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Important Safety &amp; Medical Disclaimer</p>
            <p className="mt-0.5 text-amber-800">{agent.safety_disclaimer}</p>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Hero Card */}
          <div className="card-surface p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-start gap-5">
              <div
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl text-2xl font-extrabold text-white shadow-md"
                style={{ backgroundColor: agent.brand_color || "#4F46E5" }}
              >
                {getInitials(agent.name)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    {agent.category.name}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 capitalize">
                    {agent.agent_type.replace("_", " ")}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    v{agent.current_version}.0
                  </span>
                </div>
                <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                  {agent.name}
                </h1>
                <p className="mt-1.5 text-base text-slate-600">{agent.short_description}</p>

                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-500">
                  <span className="flex items-center gap-1 text-slate-800">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    <strong>{parseFloat(agent.avg_rating || "0") > 0 ? parseFloat(agent.avg_rating).toFixed(1) : "New"}</strong>
                    <span className="text-slate-400">({agent.review_count} reviews)</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <ShoppingBag className="h-3.5 w-3.5" /> {agent.total_sales} sales
                  </span>
                  <span className="flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5" /> {agent.views_count} views
                  </span>
                  <span className="flex items-center gap-1">
                    <Cpu className="h-3.5 w-3.5" /> {agent.model_provider} / {agent.model_name}
                  </span>
                </div>
              </div>
            </div>

            {/* Creator Bar */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-100 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {getInitials(agent.creator.display_name)}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    {agent.creator.display_name}
                    {agent.creator.kyc_status === "verified" && (
                      <BadgeCheck className="h-4 w-4 text-emerald-500" />
                    )}
                  </p>
                  <p className="text-xs text-slate-500">{agent.creator.headline || "Verified AgentHub Creator"}</p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                KYC {agent.creator.kyc_status}
              </span>
            </div>
          </div>

          {/* Detailed Description & Features */}
          <div className="card-surface p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">About this agent</h2>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {agent.detailed_description}
              </p>
            </div>

            {agent.features_json.length > 0 && (
              <div>
                <h3 className="text-base font-bold text-slate-900">Key Capabilities</h3>
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {agent.features_json.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Preview Screenshots / Cards */}
            {agent.screenshots_json.length > 0 && (
              <div>
                <h3 className="text-base font-bold text-slate-900">Experience Preview</h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {agent.screenshots_json.map((sc, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-indigo-50/40 p-5"
                    >
                      <div className="flex gap-1.5 mb-3">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
                      </div>
                      <p className="text-sm font-bold text-slate-900">{sc.title}</p>
                      <p className="mt-1 text-xs text-slate-600">{sc.caption}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Approved Tools & Knowledge Base */}
            <div className="grid gap-4 sm:grid-cols-2 border-t border-slate-100 pt-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Wrench className="h-4 w-4 text-indigo-600" /> Approved Tools
                </h3>
                {agent.tools.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {agent.tools.map((t) => (
                      <span
                        key={t.id}
                        className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                        title={t.description}
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Pure reasoning &amp; text generation.</p>
                )}
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-indigo-600" /> Knowledge &amp; Integrations
                </h3>
                <p className="mt-2 text-xs text-slate-600">
                  {agent.knowledge_sources_count} indexed knowledge source(s) · Max {agent.max_tokens_per_run} tokens/run
                </p>
                {agent.integrations_json.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {agent.integrations_json.map((it) => (
                      <span key={it} className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        {it}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {agent.usage_limitations && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-2.5 text-xs text-slate-600">
                <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-800">Usage Limitations: </span>
                  {agent.usage_limitations}
                </div>
              </div>
            )}
          </div>

          {/* Reviews Section */}
          <div className="card-surface p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Customer Reviews ({agent.review_count})</h2>
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 tabular-nums">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {parseFloat(agent.avg_rating || "0") > 0 ? parseFloat(agent.avg_rating).toFixed(1) : "—"} / 5.0
              </div>
            </div>

            <form onSubmit={handleSubmitReview} className="mt-5 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Write a Review</p>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button key={s} type="button" onClick={() => setRating(s)}>
                    <Star
                      className={`h-5 w-5 ${s <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                    />
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={revTitle}
                onChange={(e) => setRevTitle(e.target.value)}
                placeholder="Short headline (optional)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <textarea
                required
                minLength={5}
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder="Share how this agent helped your workflow..."
                rows={3}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={submittingRev}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submittingRev ? "Submitting..." : "Publish Review"}
              </button>
            </form>

            <div className="mt-6 space-y-4">
              {reviews.length === 0 ? (
                <p className="text-sm text-slate-500">No reviews yet. Be the first to review this agent!</p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{r.reviewer_name || "Customer"}</span>
                        {r.is_verified_purchase && (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Verified Purchase
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">{formatDate(r.created_at)}</span>
                    </div>
                    <div className="mt-1 flex gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`}
                        />
                      ))}
                    </div>
                    {r.title && <p className="mt-2 text-sm font-semibold text-slate-900">{r.title}</p>}
                    <p className="mt-1 text-sm text-slate-600">{r.comment}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Sticky Purchase Sidebar */}
        <aside className="lg:col-span-4">
          <div className="card-surface p-6 sticky top-24 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Access &amp; Pricing</p>
              {agent.is_free ? (
                <div className="mt-2">
                  <span className="text-3xl font-extrabold text-emerald-600">Free</span>
                  <p className="text-xs text-slate-500 mt-1">Unlimited standard usage included</p>
                </div>
              ) : plans.length > 0 ? (
                <div className="mt-3 space-y-2.5">
                  {plans.map((p) => (
                    <button
                      key={p.key}
                      onClick={() => setSelectedPlan(p.key)}
                      className={`w-full flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                        selectedPlan === p.key
                          ? "border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-100"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          {p.label}
                          {p.badge && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              {p.badge}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">+ 18% GST at checkout</p>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="text-base font-extrabold text-slate-900">{formatINR(p.price)}</span>
                        <span className="block text-[11px] text-slate-500">{p.suffix}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-2">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {agent.credits_per_execution} credits
                  </span>
                  <span className="text-sm text-slate-500"> / execution</span>
                </div>
              )}
            </div>

            {/* Primary Actions */}
            <div className="space-y-2.5">
              {agent.has_access ? (
                <Link
                  href={`/chat/${agent.slug}`}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
                >
                  <MessageSquare className="h-4 w-4" />
                  Launch Agent ({agent.access_type?.replace("_", " ")})
                </Link>
              ) : (
                <>
                  {!agent.is_free && plans.length > 0 && (
                    <button
                      onClick={handleStartCheckout}
                      disabled={busy || !selectedPlan}
                      className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition"
                    >
                      {busy
                        ? "Creating order..."
                        : selectedPlan === "one_time" || selectedPlan === "pay_per_use"
                        ? "Buy Now"
                        : "Subscribe Now"}
                    </button>
                  )}
                  <Link
                    href={`/chat/${agent.slug}?demo=1`}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                  >
                    <MessageSquare className="h-4 w-4" />
                    Try Demo ({agent.trial_messages_limit} free msgs)
                  </Link>
                </>
              )}

              <button
                onClick={handleToggleSave}
                className={`flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold transition ${
                  agent.is_saved
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Bookmark className={`h-4 w-4 ${agent.is_saved ? "fill-amber-500 text-amber-500" : ""}`} />
                {agent.is_saved ? "Saved to Favourites" : "Save to Favourites"}
              </button>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-500">
              <div className="flex justify-between">
                <span>Credits per run</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {agent.is_free ? "0" : agent.credits_per_execution} cr
                </span>
              </div>
              <div className="flex justify-between">
                <span>Daily execution cap</span>
                <span className="font-semibold text-slate-800 tabular-nums">{agent.daily_execution_limit}/day</span>
              </div>
              <div className="flex justify-between">
                <span>Refund protection</span>
                <span className="font-semibold text-emerald-700">7-day review policy</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {checkoutOrder && (
        <CheckoutModal
          order={checkoutOrder}
          onClose={() => setCheckoutOrder(null)}
          onSuccess={async () => {
            await refreshMe();
            await loadData();
            setNotice("Purchase verified! You now have full access to this agent.");
          }}
        />
      )}
    </div>
  );
}
