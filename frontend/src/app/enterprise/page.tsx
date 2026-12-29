"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Trash2, UserPlus, ShieldCheck, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR, statusBadgeClasses } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";

interface OrgData {
  id: string;
  name: string;
  billing_email: string;
  seat_limit: number;
  seats_used: number;
  members: {
    id: string;
    user_id: string;
    full_name: string;
    email: string;
    member_role: string;
    joined_at: string;
  }[];
  subscriptions: {
    id: string;
    agent_name: string;
    plan_type: string;
    status: string;
    price_inr: number;
  }[];
}

export default function EnterprisePage() {
  const { user, loading: authLoading } = useAuth();
  const [org, setOrg] = useState<OrgData | null>(null);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const loadOrg = useCallback(async () => {
    try {
      const data = await apiFetch<OrgData>("/enterprise/organization");
      setOrg(data);
    } catch {
      setOrg(null);
    }
  }, []);

  useEffect(() => {
    if (user && (user.role === "enterprise" || user.role === "admin")) {
      loadOrg();
    }
  }, [user, loadOrg]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch("/enterprise/organization/members", {
        method: "POST",
        body: JSON.stringify({ email, member_role: "member" }),
      });
      setEmail("");
      setMsg("Team member added to organization.");
      await loadOrg();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not add member");
    }
  };

  const handleRemove = async (id: string) => {
    await apiFetch(`/enterprise/organization/members/${id}`, { method: "DELETE" });
    await loadOrg();
  };

  if (authLoading) return <div className="p-12 text-center text-sm text-slate-500">Loading...</div>;

  if (!user || (user.role !== "enterprise" && user.role !== "admin")) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <Building2 className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-3xl font-extrabold text-slate-900">AgentHub Enterprise</h1>
        <p className="mt-3 max-w-xl mx-auto text-slate-600">
          Centralized seat management, shared AI agent subscriptions, governance controls, and consolidated GST invoicing for your organization.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3 text-left">
          {[
            { icon: Users, title: "Team Seats", desc: "Provision and revoke member access in one click." },
            { icon: ShieldCheck, title: "Tenant Isolation", desc: "Private conversations and strict RBAC policies." },
            { icon: Building2, title: "Central Billing", desc: "Unified subscriptions and GST-ready tax invoices." },
          ].map((f) => (
            <div key={f.title} className="card-surface p-5">
              <f.icon className="h-5 w-5 text-indigo-600" />
              <p className="mt-2 font-bold text-sm text-slate-900">{f.title}</p>
              <p className="mt-1 text-xs text-slate-500">{f.desc}</p>
            </div>
          ))}
        </div>
        <Link
          href="/register?role=enterprise"
          className="mt-8 inline-block rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Create Enterprise Account
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
          <Building2 className="h-7 w-7 text-indigo-600" />
          {org?.name || "Organization Console"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Billing Email: {org?.billing_email} · Seats: {org?.seats_used} / {org?.seat_limit}
        </p>
      </div>

      {msg && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
          {msg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 card-surface overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Team Members</h2>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {org?.seats_used || 0} / {org?.seat_limit || 25} seats
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {(org?.members || []).map((m) => (
              <div key={m.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div>
                  <p className="font-bold text-slate-900">{m.full_name}</p>
                  <p className="text-xs text-slate-500">{m.email} · Joined {formatDate(m.joined_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
                    {m.member_role}
                  </span>
                  {m.member_role !== "owner" && (
                    <button onClick={() => handleRemove(m.id)} className="text-slate-400 hover:text-rose-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleInvite} className="card-surface p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-indigo-600" /> Add Existing User
            </h2>
            <p className="text-xs text-slate-500">
              Enter the email of a registered AgentHub user (e.g. <span className="font-mono">customer@agenthub.in</span>).
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
            <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
              Add to Organization
            </button>
          </form>

          <div className="card-surface p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Team Subscriptions</h2>
            <div className="space-y-2.5">
              {(org?.subscriptions || []).map((s) => (
                <div key={s.id} className="flex items-center justify-between text-sm border border-slate-100 rounded-xl p-3 bg-slate-50">
                  <div>
                    <p className="font-semibold text-slate-900">{s.agent_name}</p>
                    <p className="text-xs text-slate-500 capitalize">{s.plan_type} · {formatINR(s.price_inr)}</p>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClasses(s.status)}`}>
                    {s.status}
                  </span>
                </div>
              ))}
              {(org?.subscriptions || []).length === 0 && (
                <p className="text-xs text-slate-500">No active organization subscriptions yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
