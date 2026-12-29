import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(value: number | string | null | undefined, maximumFractionDigits = 0): string {
  const num = typeof value === "string" ? parseFloat(value) : (value ?? 0);
  if (Number.isNaN(num)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits,
    minimumFractionDigits: maximumFractionDigits > 0 ? 2 : 0,
  }).format(num);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export function getPrimaryPriceLabel(agent: {
  is_free: boolean;
  monthly_price: string;
  one_time_price: string;
  pay_per_use_price: string;
  credits_per_execution: number;
}): { main: string; sub: string } {
  if (agent.is_free) return { main: "Free", sub: "No card needed" };
  const m = parseFloat(agent.monthly_price || "0");
  if (m > 0) return { main: formatINR(m), sub: "/month" };
  const o = parseFloat(agent.one_time_price || "0");
  if (o > 0) return { main: formatINR(o), sub: "one-time" };
  const p = parseFloat(agent.pay_per_use_price || "0");
  if (p > 0) return { main: formatINR(p), sub: "/run" };
  return { main: `${agent.credits_per_execution} cr`, sub: "/run" };
}

export function statusBadgeClasses(status: string): string {
  switch (status) {
    case "approved":
    case "active":
    case "verified":
    case "captured":
    case "completed":
    case "processed":
    case "success":
    case "eligible":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "pending_review":
    case "pending":
    case "requested":
    case "processing":
    case "created":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "rejected":
    case "suspended":
    case "failed":
    case "canceled":
    case "refunded":
    case "blocked":
    case "reversed":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
