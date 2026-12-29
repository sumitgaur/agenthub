import Link from "next/link";
import { Bot, ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white mt-20 no-print">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Bot className="h-4 w-4" />
              </div>
              <span className="text-base font-bold text-slate-900">AgentHub</span>
            </Link>
            <p className="mt-3 text-sm text-slate-500 leading-relaxed">
              The global multi-vendor AI Agent marketplace. Discover specialized agents, delegate work, and monetize AI innovations with an 85% creator share.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Sandboxed Execution
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">Marketplace</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li><Link href="/agents" className="hover:text-indigo-600">Browse All Agents</Link></li>
              <li><Link href="/agents?pricing_model=free" className="hover:text-indigo-600">Free Agents</Link></li>
              <li><Link href="/agents?category=finance-accounting" className="hover:text-indigo-600">Finance &amp; GST</Link></li>
              <li><Link href="/agents?category=coding-development" className="hover:text-indigo-600">Coding &amp; Dev</Link></li>
              <li><Link href="/agents?category=healthcare-wellness" className="hover:text-indigo-600">Healthcare &amp; Wellness</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">Creators &amp; Teams</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li><Link href="/creator" className="hover:text-indigo-600">Creator Studio</Link></li>
              <li><Link href="/creator/agents/new" className="hover:text-indigo-600">Publish an Agent</Link></li>
              <li><Link href="/enterprise" className="hover:text-indigo-600">Enterprise Teams</Link></li>
              <li><Link href="/register?role=creator" className="hover:text-indigo-600">Become a Seller (85%)</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">Platform</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li><Link href="/dashboard" className="hover:text-indigo-600">Customer Dashboard</Link></li>
              <li><Link href="/dashboard?tab=credits" className="hover:text-indigo-600">Credits &amp; Pricing</Link></li>
              <li><Link href="/admin" className="hover:text-indigo-600">Admin Console</Link></li>
              <li><Link href="/#faq" className="hover:text-indigo-600">FAQ &amp; Safety Policy</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} AgentHub Marketplace. Built for India &amp; global expansion.</p>
          <p>Healthcare agents provide educational guidance only and do not replace licensed medical professionals.</p>
        </div>
      </div>
    </footer>
  );
}
