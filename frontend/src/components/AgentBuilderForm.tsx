"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Loader2, Plus, Send, Save, Trash2, Wrench } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { AgentTool, Category, CreatorAgentDetail, KnowledgeSource } from "@/lib/types";

interface Props {
  existingAgent?: CreatorAgentDetail;
}

const PRICING_MODELS = [
  { key: "monthly", label: "Monthly Sub" },
  { key: "annual", label: "Annual Sub" },
  { key: "one_time", label: "One-Time" },
  { key: "pay_per_use", label: "Pay-Per-Use" },
  { key: "credit", label: "Credits" },
];

export function AgentBuilderForm({ existingAgent }: Props) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [tools, setTools] = useState<AgentTool[]>([]);

  const [name, setName] = useState(existingAgent?.name || "");
  const [categoryId, setCategoryId] = useState(existingAgent?.category?.id || "");
  const [brandColor, setBrandColor] = useState(existingAgent?.brand_color || "#4F46E5");
  const [shortDesc, setShortDesc] = useState(existingAgent?.short_description || "");
  const [detailedDesc, setDetailedDesc] = useState(existingAgent?.detailed_description || "");
  const [agentType, setAgentType] = useState<string>(existingAgent?.agent_type || "conversational");
  const [modelProvider, setModelProvider] = useState(existingAgent?.model_provider || "openai");
  const [modelName, setModelName] = useState(existingAgent?.model_name || "gpt-4o-mini");
  const [systemInstructions, setSystemInstructions] = useState(existingAgent?.system_instructions || "");
  const [featuresText, setFeaturesText] = useState((existingAgent?.features_json || []).join("\n"));
  const [integrationsText, setIntegrationsText] = useState((existingAgent?.integrations_json || []).join(", "));
  const [usageLimitations, setUsageLimitations] = useState(existingAgent?.usage_limitations || "");
  const [safetyDisclaimer, setSafetyDisclaimer] = useState(existingAgent?.safety_disclaimer || "");
  const [externalApi, setExternalApi] = useState(existingAgent?.external_api_endpoint || "");

  const [isFree, setIsFree] = useState(existingAgent?.is_free || false);
  const [models, setModels] = useState<string[]>(existingAgent?.pricing_models_json || ["monthly", "credit"]);
  const [monthlyPrice, setMonthlyPrice] = useState(existingAgent?.monthly_price || "499");
  const [annualPrice, setAnnualPrice] = useState(existingAgent?.annual_price || "4790");
  const [oneTimePrice, setOneTimePrice] = useState(existingAgent?.one_time_price || "0");
  const [ppuPrice, setPpuPrice] = useState(existingAgent?.pay_per_use_price || "0");
  const [creditsPerRun, setCreditsPerRun] = useState(String(existingAgent?.credits_per_execution ?? 1));
  const [trialLimit, setTrialLimit] = useState(String(existingAgent?.trial_messages_limit ?? 3));
  const [dailyLimit, setDailyLimit] = useState(String(existingAgent?.daily_execution_limit ?? 100));
  const [selectedTools, setSelectedTools] = useState<string[]>(existingAgent?.tool_ids || []);

  // Knowledge sources (available once agent is saved)
  const [knowledgeSources, setKnowledgeSources] = useState<KnowledgeSource[]>(existingAgent?.knowledge_sources || []);
  const [kbTitle, setKbTitle] = useState("");
  const [kbContent, setKbContent] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<Category[]>("/marketplace/categories", { skipAuth: true }),
      apiFetch<AgentTool[]>("/marketplace/tools", { skipAuth: true }),
    ]).then(([cats, ts]) => {
      setCategories(cats);
      setTools(ts);
      if (!categoryId && cats.length > 0) setCategoryId(cats[0].id);
    });
  }, [categoryId]);

  const toggleTool = (id: string) => {
    setSelectedTools((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const toggleModel = (key: string) => {
    setModels((prev) => (prev.includes(key) ? prev.filter((m) => m !== key) : [...prev, key]));
  };

  const handleSave = async (submitForReview: boolean) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        name,
        category_id: categoryId,
        brand_color: brandColor,
        short_description: shortDesc,
        detailed_description: detailedDesc,
        agent_type: agentType,
        model_provider: modelProvider,
        model_name: modelName,
        system_instructions: systemInstructions,
        features_json: featuresText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        integrations_json: integrationsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        usage_limitations: usageLimitations || null,
        safety_disclaimer: safetyDisclaimer || null,
        external_api_endpoint: externalApi || null,
        is_free: isFree,
        pricing_models_json: isFree ? ["free"] : models,
        monthly_price: Number(monthlyPrice || 0),
        annual_price: Number(annualPrice || 0),
        one_time_price: Number(oneTimePrice || 0),
        pay_per_use_price: Number(ppuPrice || 0),
        credits_per_execution: Number(creditsPerRun || 0),
        trial_messages_limit: Number(trialLimit || 3),
        daily_execution_limit: Number(dailyLimit || 100),
        tool_ids: selectedTools,
      };

      const saved = existingAgent
        ? await apiFetch<CreatorAgentDetail>(`/creator/agents/${existingAgent.id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : await apiFetch<CreatorAgentDetail>("/creator/agents", {
            method: "POST",
            body: JSON.stringify(body),
          });

      if (submitForReview) {
        await apiFetch(`/creator/agents/${saved.id}/submit`, { method: "POST" });
        router.push("/creator?submitted=1");
        return;
      }

      if (!existingAgent) {
        router.push(`/creator/agents/${saved.id}/edit`);
      } else {
        setNotice(`Saved draft (v${saved.current_version}.0).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save agent");
    } finally {
      setSaving(false);
    }
  };

  const handleAddKb = async () => {
    if (!existingAgent || !kbTitle.trim() || !kbContent.trim()) return;
    try {
      const created = await apiFetch<KnowledgeSource>(`/creator/agents/${existingAgent.id}/knowledge`, {
        method: "POST",
        body: JSON.stringify({ title: kbTitle, source_type: "text", content: kbContent }),
      });
      setKnowledgeSources((prev) => [...prev, created]);
      setKbTitle("");
      setKbContent("");
      setNotice("Knowledge source indexed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add knowledge source");
    }
  };

  const handleDeleteKb = async (id: string) => {
    if (!existingAgent) return;
    await apiFetch(`/creator/agents/${existingAgent.id}/knowledge/${id}`, { method: "DELETE" });
    setKnowledgeSources((prev) => prev.filter((k) => k.id !== id));
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}
      {existingAgent?.rejection_reason && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Admin Review Note:</strong> {existingAgent.rejection_reason}
        </div>
      )}

      {/* Basic Listing Info */}
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">1. Listing Identity</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Agent Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. TaxMate GST Copilot"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Category *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Agent Type</label>
            <select
              value={agentType}
              onChange={(e) => setAgentType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="conversational">Conversational</option>
              <option value="knowledge_based">Knowledge-Based (RAG)</option>
              <option value="research">Research</option>
              <option value="workflow">Workflow</option>
              <option value="tool_enabled">Tool-Enabled</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Model Provider</label>
            <select
              value={modelProvider}
              onChange={(e) => setModelProvider(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="openai">OpenAI</option>
              <option value="google">Google Gemini</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Model Selection</label>
            <select
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="gpt-4o-mini">gpt-4o-mini (Fast &amp; Low Cost)</option>
              <option value="gpt-4o">gpt-4o (High Reasoning)</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro</option>
              <option value="claude-3-5-sonnet">claude-3-5-sonnet</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-600">Brand Accent:</label>
          <input
            type="color"
            value={brandColor}
            onChange={(e) => setBrandColor(e.target.value)}
            className="h-8 w-12 rounded cursor-pointer border border-slate-200"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Short Description (15–320 chars) *</label>
          <input
            type="text"
            value={shortDesc}
            onChange={(e) => setShortDesc(e.target.value)}
            placeholder="One crisp line explaining what task this agent automates..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Detailed Description *</label>
          <textarea
            rows={4}
            value={detailedDesc}
            onChange={(e) => setDetailedDesc(e.target.value)}
            placeholder="Explain outcomes, ideal users, and example prompts..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Features (one per line)</label>
            <textarea
              rows={3}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"GST split checks\nRunway modeling\nSummary exports"}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Supported Integrations (comma separated)</label>
            <input
              type="text"
              value={integrationsText}
              onChange={(e) => setIntegrationsText(e.target.value)}
              placeholder="Notion, Slack, Google Sheets"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
            <label className="block text-xs font-semibold text-slate-600 mt-3 mb-1">Usage Limitations</label>
            <input
              type="text"
              value={usageLimitations}
              onChange={(e) => setUsageLimitations(e.target.value)}
              placeholder="Not legal or medical advice..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      </div>

      {/* System Instructions & Guardrails */}
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">2. Controlled Configuration &amp; Instructions</h2>
        <p className="text-xs text-slate-500">
          MVP safety guarantee: Agents execute strictly via controlled configuration — no arbitrary uploaded code is executed on AgentHub servers.
        </p>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">System Instructions *</label>
          <textarea
            rows={5}
            value={systemInstructions}
            onChange={(e) => setSystemInstructions(e.target.value)}
            placeholder="Define the agent's persona, domain rules, output structure, and constraints..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Safety Disclaimer (mandatory for Healthcare)</label>
            <input
              type="text"
              value={safetyDisclaimer}
              onChange={(e) => setSafetyDisclaimer(e.target.value)}
              placeholder="Optional — auto-enforced for healthcare category"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">External API Endpoint Metadata (optional)</label>
            <input
              type="url"
              value={externalApi}
              onChange={(e) => setExternalApi(e.target.value)}
              placeholder="https://api.example.com/webhook"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Approved Tools */}
      <div className="card-surface p-6 space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-indigo-600" /> 3. Approved Tool Permissions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((t) => {
            const checked = selectedTools.includes(t.id);
            return (
              <label
                key={t.id}
                className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition ${
                  checked ? "border-indigo-500 bg-indigo-50/50" : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTool(t.id)}
                  className="mt-0.5 accent-indigo-600"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">{t.name}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{t.description}</p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Knowledge Sources */}
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-indigo-600" /> 4. Knowledge Base Sources
        </h2>
        {!existingAgent ? (
          <p className="text-xs text-slate-500">Save your draft first to attach indexed knowledge base documents.</p>
        ) : (
          <>
            <div className="space-y-2">
              {knowledgeSources.map((ks) => (
                <div key={ks.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{ks.title} ({ks.token_estimate} est. tokens)</p>
                    <p className="text-slate-600 mt-0.5 line-clamp-2">{ks.content}</p>
                  </div>
                  <button type="button" onClick={() => handleDeleteKb(ks.id)} className="text-slate-400 hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={kbTitle}
                onChange={(e) => setKbTitle(e.target.value)}
                placeholder="Document title"
                className="sm:col-span-4 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={kbContent}
                onChange={(e) => setKbContent(e.target.value)}
                placeholder="Paste reference policy, FAQ, or domain excerpt..."
                className="sm:col-span-6 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleAddKb}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          </>
        )}
      </div>

      {/* Pricing & Trial Limits */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">5. Pricing &amp; Limits (INR — You keep 85%)</h2>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} className="accent-emerald-600" />
            Free Agent
          </label>
        </div>

        {!isFree && (
          <>
            <div className="flex flex-wrap gap-2">
              {PRICING_MODELS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => toggleModel(m.key)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                    models.includes(m.key)
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-white border-slate-200 text-slate-600"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-5 tabular-nums">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Monthly (₹)</label>
                <input type="number" min={0} value={monthlyPrice} onChange={(e) => setMonthlyPrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Annual (₹)</label>
                <input type="number" min={0} value={annualPrice} onChange={(e) => setAnnualPrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">One-Time (₹)</label>
                <input type="number" min={0} value={oneTimePrice} onChange={(e) => setOneTimePrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Pay-Per-Use (₹)</label>
                <input type="number" min={0} value={ppuPrice} onChange={(e) => setPpuPrice(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Credits / Run</label>
                <input type="number" min={0} value={creditsPerRun} onChange={(e) => setCreditsPerRun(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Free Trial Demo Messages</label>
            <input type="number" min={0} max={20} value={trialLimit} onChange={(e) => setTrialLimit(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Daily Execution Cap / User</label>
            <input type="number" min={5} max={2000} value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-3 pb-10">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave(false)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Draft
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Submit for Admin Review
        </button>
      </div>
    </div>
  );
}
