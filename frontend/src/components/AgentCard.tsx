import Link from "next/link";
import { BadgeCheck, Star, ArrowUpRight } from "lucide-react";
import type { AgentCard as AgentCardType } from "@/lib/types";
import { getInitials, getPrimaryPriceLabel } from "@/lib/format";

export function AgentCard({ agent }: { agent: AgentCardType }) {
  const price = getPrimaryPriceLabel(agent);

  return (
    <Link
      href={`/agents/${agent.slug}`}
      className="card-surface card-hover group flex flex-col h-full p-5 relative overflow-hidden"
    >
      {/* Top Row: Avatar + Badges */}
      <div className="flex items-start justify-between gap-3">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-sm"
          style={{ backgroundColor: agent.brand_color || "#4F46E5" }}
        >
          {getInitials(agent.name)}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {agent.is_featured && (
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
              Featured
            </span>
          )}
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
            {agent.category.name.split("&")[0].trim()}
          </span>
        </div>
      </div>

      {/* Title & Creator */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition line-clamp-1">
            {agent.name}
          </h3>
          <ArrowUpRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 transition shrink-0" />
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
          <span className="truncate">{agent.creator.display_name}</span>
          {agent.creator.kyc_status === "verified" && (
            <BadgeCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          )}
        </div>
      </div>

      {/* Short Description */}
      <p className="mt-3 text-sm text-slate-600 line-clamp-2 leading-relaxed flex-1">
        {agent.short_description}
      </p>

      {/* Capabilities meta */}
      <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-slate-500">
        <span className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 capitalize">
          {agent.agent_type.replace("_", " ")}
        </span>
        <span className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5">
          {agent.model_name}
        </span>
      </div>

      {/* Footer: Rating & Price */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
        <div className="flex items-center gap-1 text-sm tabular-nums">
          <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
          <span className="font-semibold text-slate-900">
            {parseFloat(agent.avg_rating || "0") > 0 ? parseFloat(agent.avg_rating).toFixed(1) : "New"}
          </span>
          {agent.review_count > 0 && (
            <span className="text-xs text-slate-400">({agent.review_count})</span>
          )}
        </div>

        <div className="text-right tabular-nums">
          <span
            className={`text-sm font-bold ${agent.is_free ? "text-emerald-600" : "text-slate-900"}`}
          >
            {price.main}
          </span>
          <span className="ml-1 text-[11px] text-slate-500">{price.sub}</span>
        </div>
      </div>
    </Link>
  );
}
