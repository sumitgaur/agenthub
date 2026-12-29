"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { CreatorAgentDetail } from "@/lib/types";
import { AgentBuilderForm } from "@/components/AgentBuilderForm";

export default function EditAgentPage() {
  const { id } = useParams<{ id: string }>();
  const [agent, setAgent] = useState<CreatorAgentDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<CreatorAgentDetail>(`/creator/agents/${id}`)
      .then(setAgent)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="p-12 text-center text-sm text-slate-500">Loading builder...</div>;
  if (!agent) return <div className="p-12 text-center text-sm text-rose-600">Agent not found or access denied.</div>;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link href="/creator" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600 mb-4">
        <ArrowLeft className="h-4 w-4" /> Back to Creator Studio
      </Link>
      <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Edit: {agent.name}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">
        Version {agent.current_version}.0 · Status: <span className="font-semibold capitalize">{agent.status.replace("_", " ")}</span>
      </p>
      <AgentBuilderForm existingAgent={agent} />
    </div>
  );
}
