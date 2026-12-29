"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter, Search, SlidersHorizontal, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Category, PaginatedAgents } from "@/lib/types";
import { AgentCard } from "@/components/AgentCard";

function MarketplaceContent() {
  const router = useRouter();
  const params = useSearchParams();

  const [q, setQ] = useState(params.get("q") || "");
  const [category, setCategory] = useState(params.get("category") || "all");
  const [pricingModel, setPricingModel] = useState(params.get("pricing_model") || "all");
  const [agentType, setAgentType] = useState(params.get("agent_type") || "all");
  const [minRating, setMinRating] = useState(params.get("min_rating") || "0");
  const [maxPrice, setMaxPrice] = useState(params.get("max_price") || "");
  const [sort, setSort] = useState(params.get("sort") || "recommended");
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<Category[]>([]);
  const [result, setResult] = useState<PaginatedAgents | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    apiFetch<Category[]>("/marketplace/categories", { skipAuth: true })
      .then(setCategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setQ(params.get("q") || "");
    setCategory(params.get("category") || "all");
    setPricingModel(params.get("pricing_model") || "all");
    setSort(params.get("sort") || "recommended");
  }, [params]);

  useEffect(() => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (category !== "all") sp.set("category", category);
    if (pricingModel !== "all") sp.set("pricing_model", pricingModel);
    if (agentType !== "all") sp.set("agent_type", agentType);
    if (parseFloat(minRating) > 0) sp.set("min_rating", minRating);
    if (maxPrice && !Number.isNaN(Number(maxPrice))) sp.set("max_price", maxPrice);
    sp.set("sort", sort);
    sp.set("page", String(page));
    sp.set("page_size", "12");

    setLoading(true);
    apiFetch<PaginatedAgents>(`/marketplace/agents?${sp.toString()}`, { skipAuth: true })
      .then(setResult)
      .catch(() => setResult({ items: [], total: 0, page: 1, page_size: 12, total_pages: 0 }))
      .finally(() => setLoading(false));
  }, [q, category, pricingModel, agentType, minRating, maxPrice, sort, page]);

  const clearFilters = () => {
    setQ("");
    setCategory("all");
    setPricingModel("all");
    setAgentType("all");
    setMinRating("0");
    setMaxPrice("");
    setSort("recommended");
    setPage(1);
    router.push("/agents");
  };

  const filterSidebar = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Filter className="h-4 w-4 text-indigo-600" /> Filters
        </h3>
        <button onClick={clearFilters} className="text-xs font-semibold text-indigo-600 hover:underline">
          Reset all
        </button>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Category
        </label>
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name} ({c.agent_count})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Pricing Model
        </label>
        <div className="space-y-1.5 text-sm">
          {[
            ["all", "All models"],
            ["free", "Free only"],
            ["paid", "Paid only"],
            ["monthly", "Monthly subscription"],
            ["annual", "Annual subscription"],
            ["one_time", "One-time purchase"],
            ["pay_per_use", "Pay-per-use"],
            ["credit", "Credit-based"],
          ].map(([val, label]) => (
            <label key={val} className="flex items-center gap-2.5 cursor-pointer text-slate-700">
              <input
                type="radio"
                name="pricing"
                checked={pricingModel === val}
                onChange={() => {
                  setPricingModel(val);
                  setPage(1);
                }}
                className="accent-indigo-600"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Agent Type
        </label>
        <select
          value={agentType}
          onChange={(e) => {
            setAgentType(e.target.value);
            setPage(1);
          }}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
        >
          <option value="all">All Types</option>
          <option value="conversational">Conversational</option>
          <option value="knowledge_based">Knowledge-Based (RAG)</option>
          <option value="research">Research</option>
          <option value="workflow">Workflow</option>
          <option value="tool_enabled">Tool-Enabled</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Max Price (₹)
        </label>
        <input
          type="number"
          min={0}
          value={maxPrice}
          onChange={(e) => {
            setMaxPrice(e.target.value);
            setPage(1);
          }}
          placeholder="e.g. 1000"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
          Minimum Rating
        </label>
        <select
          value={minRating}
          onChange={(e) => {
            setMinRating(e.target.value);
            setPage(1);
          }}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="0">Any rating</option>
          <option value="4.5">4.5+ stars</option>
          <option value="4">4.0+ stars</option>
          <option value="3">3.0+ stars</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            AI Agent Marketplace
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {result ? `${result.total} verified AI agents ready to deploy` : "Discover specialized agents across 12 categories"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or capability..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700"
          >
            <option value="recommended">Recommended</option>
            <option value="popular">Most Popular</option>
            <option value="rating">Highest Rated</option>
            <option value="recent">Recently Published</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>

          <button
            onClick={() => setDrawerOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </button>
        </div>
      </div>

      {/* Layout */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <aside className="hidden lg:block lg:col-span-3">
          <div className="card-surface p-5 sticky top-24">{filterSidebar}</div>
        </aside>

        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="card-surface h-56 animate-pulse bg-slate-100" />
              ))}
            </div>
          ) : result && result.items.length > 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {result.items.map((agent) => (
                  <AgentCard key={agent.id} agent={agent} />
                ))}
              </div>
              {result.total_pages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-sm text-slate-600 px-3">
                    Page {result.page} of {result.total_pages}
                  </span>
                  <button
                    disabled={page >= result.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="card-surface p-12 text-center">
              <p className="text-lg font-bold text-slate-900">No matching agents found</p>
              <p className="mt-1 text-sm text-slate-500">
                Try loosening your search terms or clearing active filters.
              </p>
              <button
                onClick={clearFilters}
                className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setDrawerOpen(false)} />
          <div className="relative ml-auto w-80 max-w-full bg-white h-full p-6 overflow-y-auto shadow-2xl">
            <div className="flex justify-end mb-3">
              <button onClick={() => setDrawerOpen(false)} className="rounded-lg p-1 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterSidebar}
            <button
              onClick={() => setDrawerOpen(false)}
              className="mt-6 w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white"
            >
              Show Results
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AgentsPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading marketplace...</div>}>
      <MarketplaceContent />
    </Suspense>
  );
}
