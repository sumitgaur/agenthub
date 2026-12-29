"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AgentBuilderForm } from "@/components/AgentBuilderForm";

export default function NewAgentPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link href="/creator" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600 mb-4">
        <ArrowLeft className="h-4 w-4" /> Back to Creator Studio
      </Link>
      <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Publish New AI Agent</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">
        Configure your agent listing, model, system instructions, approved tools, and INR pricing.
      </p>
      <AgentBuilderForm />
    </div>
  );
}
