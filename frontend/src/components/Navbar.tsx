"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Coins,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
  Building2,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";

export function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/agents?q=${encodeURIComponent(q)}` : "/agents");
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md no-print">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200">
            <Bot className="h-5 w-5" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="text-lg font-bold tracking-tight text-slate-900">AgentHub</span>
            <span className="text-[10px] font-medium tracking-wide text-slate-500 uppercase">
              AI Marketplace
            </span>
          </div>
        </Link>

        {/* Global Search */}
        <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md items-center relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents, tasks, or capabilities..."
            className="w-full rounded-full border border-slate-200 bg-slate-50/80 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 transition"
          />
        </form>

        {/* Nav Links */}
        <nav className="hidden lg:flex items-center gap-1 text-sm font-medium text-slate-600">
          <Link href="/agents" className="rounded-lg px-3 py-2 hover:bg-slate-100 hover:text-slate-900 transition">
            Explore
          </Link>
          <Link href="/creator" className="rounded-lg px-3 py-2 hover:bg-slate-100 hover:text-slate-900 transition">
            Sell Agents
          </Link>
          <Link href="/enterprise" className="rounded-lg px-3 py-2 hover:bg-slate-100 hover:text-slate-900 transition">
            Enterprise
          </Link>
          {user?.role === "admin" && (
            <Link
              href="/admin"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition"
            >
              <ShieldCheck className="h-4 w-4" />
              Admin
            </Link>
          )}
        </nav>

        {/* Right Actions */}
        <div className="hidden md:flex items-center gap-2.5">
          {user ? (
            <>
              <Link
                href="/dashboard?tab=credits"
                className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition tabular-nums"
                title="Usage credits balance"
              >
                <Coins className="h-3.5 w-3.5 text-amber-600" />
                {user.credit_balance} cr
              </Link>

              <div className="relative">
                <button
                  onClick={() => setMenuOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-full border border-slate-200 bg-white pl-1.5 pr-3 py-1 hover:bg-slate-50 transition"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {user.full_name.charAt(0).toUpperCase()}
                  </div>
                  <span className="max-w-[120px] truncate text-sm font-medium text-slate-800">
                    {user.full_name.split(" ")[0]}
                  </span>
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 z-20 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-200/60">
                      <div className="px-3 py-2 border-b border-slate-100 mb-1">
                        <p className="text-sm font-semibold text-slate-900 truncate">{user.full_name}</p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                        <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          {user.role}
                        </span>
                      </div>
                      <Link
                        href="/dashboard"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <LayoutDashboard className="h-4 w-4 text-slate-400" />
                        Customer Dashboard
                      </Link>
                      {(user.role === "creator" || user.role === "admin") && (
                        <Link
                          href="/creator"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          <Sparkles className="h-4 w-4 text-indigo-500" />
                          Creator Studio
                        </Link>
                      )}
                      {(user.role === "enterprise" || user.role === "admin") && (
                        <Link
                          href="/enterprise"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          <Building2 className="h-4 w-4 text-emerald-500" />
                          Enterprise Team
                        </Link>
                      )}
                      {user.role === "admin" && (
                        <Link
                          href="/admin"
                          onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                        >
                          <ShieldCheck className="h-4 w-4 text-violet-500" />
                          Admin Console
                        </Link>
                      )}
                      <Link
                        href="/dashboard?tab=profile"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <UserIcon className="h-4 w-4 text-slate-400" />
                        Account Settings
                      </Link>
                      <button
                        onClick={async () => {
                          setMenuOpen(false);
                          await logout();
                          router.push("/");
                        }}
                        className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 border-t border-slate-100"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-200 hover:bg-indigo-700 transition"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 pb-5 pt-3 space-y-3">
          <form onSubmit={handleSearch} className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search AI agents..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm"
            />
          </form>
          <div className="grid gap-1 text-sm font-medium">
            <Link href="/agents" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 hover:bg-slate-50">
              Explore Marketplace
            </Link>
            <Link href="/creator" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 hover:bg-slate-50">
              Creator Studio (Sell Agents)
            </Link>
            <Link href="/enterprise" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 hover:bg-slate-50">
              Enterprise
            </Link>
            {user && (
              <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 hover:bg-slate-50">
                Customer Dashboard ({user.credit_balance} cr)
              </Link>
            )}
            {user?.role === "admin" && (
              <Link href="/admin" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-indigo-700 bg-indigo-50">
                Admin Console
              </Link>
            )}
          </div>
          {!user ? (
            <div className="flex gap-2 pt-2">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-800"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white"
              >
                Get Started
              </Link>
            </div>
          ) : (
            <button
              onClick={async () => {
                setMobileOpen(false);
                await logout();
                router.push("/");
              }}
              className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2 text-sm font-semibold text-rose-700"
            >
              Sign Out
            </button>
          )}
        </div>
      )}
    </header>
  );
}
