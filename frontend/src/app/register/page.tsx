"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Bot, Building2, Loader2, Sparkles, User as UserIcon } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import type { UserRole } from "@/lib/types";

function RegisterForm() {
  const { register } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const initialRole = (params.get("role") as UserRole) || "customer";

  const [role, setRole] = useState<UserRole>(
    ["customer", "creator", "enterprise"].includes(initialRole) ? initialRole : "customer"
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [extraName, setExtraName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const user = await register({
        full_name: fullName,
        email,
        password,
        role,
        creator_display_name: role === "creator" ? extraName || fullName : undefined,
        organization_name: role === "enterprise" ? extraName || `${fullName}'s Team` : undefined,
      });
      if (user.role === "creator") router.push("/creator");
      else if (user.role === "enterprise") router.push("/enterprise");
      else router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-lg flex-col justify-center px-4 py-12">
      <div className="card-surface p-8">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
            <Bot className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Create your AgentHub account</h1>
          <p className="mt-1 text-sm text-slate-500">Includes 50 welcome credits to test AI agents immediately.</p>
        </div>

        {/* Role Selector */}
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          {[
            { id: "customer" as UserRole, label: "Customer", desc: "Use agents", icon: UserIcon },
            { id: "creator" as UserRole, label: "Creator", desc: "Sell (85%)", icon: Sparkles },
            { id: "enterprise" as UserRole, label: "Enterprise", desc: "Teams", icon: Building2 },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRole(r.id)}
              className={`rounded-xl border p-3 text-center transition ${
                role === r.id
                  ? "border-indigo-600 bg-indigo-50/70 text-indigo-800 ring-2 ring-indigo-100"
                  : "border-slate-200 hover:border-slate-300 text-slate-700"
              }`}
            >
              <r.icon className="h-5 w-5 mx-auto mb-1" />
              <p className="text-xs font-bold">{r.label}</p>
              <p className="text-[10px] text-slate-500">{r.desc}</p>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Priya Sharma"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          {role !== "customer" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {role === "creator" ? "Creator / Studio Display Name" : "Organization Name"}
              </label>
              <input
                type="text"
                value={extraName}
                onChange={(e) => setExtraName(e.target.value)}
                placeholder={role === "creator" ? "Kulkarni AI Labs" : "Apex Ventures Pvt Ltd"}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Strong password"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Account
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-500">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}
