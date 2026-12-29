"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Coins,
  Loader2,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Wrench,
} from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { getInitials } from "@/lib/format";
import type { AgentDetail, Conversation, Message } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

function ChatWorkspaceContent() {
  const { agentSlug } = useParams<{ agentSlug: string }>();
  const searchParams = useSearchParams();
  const initialConvId = searchParams.get("conv");
  const isDemoParam = searchParams.get("demo") === "1";

  const router = useRouter();
  const { user, loading: authLoading, refreshMe } = useAuth();

  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoRemaining, setDemoRemaining] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async (agentId: string) => {
    try {
      const list = await apiFetch<Conversation[]>("/chat/conversations");
      setConversations(list.filter((c) => c.agent_id === agentId));
    } catch {
      // ignore
    }
  }, []);

  const loadConversation = useCallback(async (convId: string) => {
    try {
      const detail = await apiFetch<Conversation>(`/chat/conversations/${convId}`);
      setActiveConvId(detail.id);
      setMessages(detail.messages || []);
    } catch {
      setActiveConvId(null);
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push(`/login?next=/chat/${agentSlug}${isDemoParam ? "?demo=1" : ""}`);
      return;
    }
    if (!user) return;
    apiFetch<AgentDetail>(`/marketplace/agents/${agentSlug}`)
      .then(async (a) => {
        setAgent(a);
        await loadConversations(a.id);
        if (initialConvId) await loadConversation(initialConvId);
      })
      .catch(() => setError("Could not load this agent."));
  }, [authLoading, user, agentSlug, initialConvId, isDemoParam, router, loadConversations, loadConversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!agent || !input.trim() || sending) return;
    const text = input.trim();
    setInput("");
    setSending(true);
    setError(null);

    try {
      const res = await apiFetch<{
        conversation_id: string;
        user_message: Message;
        assistant_message: Message;
        credits_remaining: number;
        demo_messages_remaining?: number | null;
      }>("/chat/send", {
        method: "POST",
        body: JSON.stringify({
          agent_id: agent.id,
          conversation_id: activeConvId,
          message: text,
          is_demo: isDemoParam && !agent.has_access,
        }),
      });
      setActiveConvId(res.conversation_id);
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      if (res.demo_messages_remaining !== undefined) setDemoRemaining(res.demo_messages_remaining);
      await refreshMe();
      await loadConversations(agent.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Failed to send message");
      }
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConv = async (id: string) => {
    await apiFetch(`/chat/conversations/${id}`, { method: "DELETE" });
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    if (agent) await loadConversations(agent.id);
  };

  if (authLoading || !agent) {
    return (
      <div className="mx-auto max-w-6xl p-10 text-center text-sm text-slate-500">
        {error || "Loading agent workspace..."}
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-7xl flex-col lg:flex-row border-x border-slate-200 bg-white">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70">
        <div className="p-4 border-b border-slate-200">
          <Link
            href={`/agents/${agent.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600 mb-3"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Agent Details
          </Link>
          <button
            onClick={() => {
              setActiveConvId(null);
              setMessages([]);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-4 w-4" /> New Conversation
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            History
          </p>
          {conversations.length === 0 ? (
            <p className="px-2 text-xs text-slate-400">No saved chats yet.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition cursor-pointer ${
                  activeConvId === c.id
                    ? "bg-white border border-indigo-200 text-indigo-800 shadow-sm font-semibold"
                    : "hover:bg-white text-slate-700"
                }`}
                onClick={() => loadConversation(c.id)}
              >
                <span className="truncate flex-1">{c.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteConv(c.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
              style={{ backgroundColor: agent.brand_color || "#4F46E5" }}
            >
              {getInitials(agent.name)}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{agent.name}</p>
              <p className="text-[11px] text-slate-500">
                {agent.model_provider} · {agent.model_name}
                {!agent.has_access || isDemoParam ? " · Demo Preview" : ` · ${agent.access_type?.replace("_", " ")}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {demoRemaining !== null && (
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                {demoRemaining} demo msgs left
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800 tabular-nums">
              <Coins className="h-3 w-3 text-amber-600" />
              {user?.credit_balance} cr
            </span>
          </div>
        </div>

        {/* Healthcare Safety Notice */}
        {agent.safety_disclaimer && (
          <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{agent.safety_disclaimer}</span>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-5 bg-slate-50/40">
          {messages.length === 0 && (
            <div className="mx-auto max-w-xl py-10 text-center">
              <div
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-md"
                style={{ backgroundColor: agent.brand_color || "#4F46E5" }}
              >
                {getInitials(agent.name)}
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">Start a session with {agent.name}</h2>
              <p className="mt-1 text-sm text-slate-500">{agent.short_description}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {[
                  "What can you help me with?",
                  "Build a step-by-step action plan for my goal.",
                  "Analyze ₹1,000 * 0.85 creator share vs 0.15 fee.",
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => setInput(prompt)}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 transition"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                  m.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-800"
                }`}
              >
                <div className="whitespace-pre-wrap">{m.content}</div>

                {m.role === "assistant" && (m.tool_calls_json?.length > 0 || m.citations_json?.length > 0) && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
                    {m.tool_calls_json?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.tool_calls_json.map((tc, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700"
                          >
                            <Wrench className="h-3 w-3" /> {tc.tool}: {tc.output}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.citations_json?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.citations_json.map((c, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                          >
                            <BookOpen className="h-3 w-3" /> {c.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {m.role === "assistant" && (
                  <div className="mt-2 flex items-center gap-3 text-[10px] text-slate-400 tabular-nums">
                    <span>{m.tokens_in + m.tokens_out} tokens</span>
                    <span>₹{parseFloat(m.cost_inr || "0").toFixed(4)}</span>
                    {m.credits_used > 0 && <span>-{m.credits_used} cr</span>}
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Running agent securely...
              </div>
            </div>
          )}

          {error && (
            <div className="mx-auto max-w-lg rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-3">
              <span>{error}</span>
              <Link
                href={`/agents/${agent.slug}`}
                className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white"
              >
                Subscribe
              </Link>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-4">
          <div className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={`Message ${agent.name}... (Shift+Enter for new line)`}
              className="flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40 transition"
            >
              <Send className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400 text-center">
            Protected by prompt-injection guardrails, spending limits, and server-side key isolation.
          </p>
        </form>
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading chat...</div>}>
      <ChatWorkspaceContent />
    </Suspense>
  );
}
