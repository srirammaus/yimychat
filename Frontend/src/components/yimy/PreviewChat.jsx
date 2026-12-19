import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Send, RotateCcw, Timer, Info, Sparkles, Zap, ChevronDown, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useYimy } from "@/lib/yimy/store";
import { CAPABILITY_PROFILES } from "@/lib/yimy/mockData";
import { createRun, chooseOption, submitInput, simulateTimeout } from "@/lib/yimy/engine";
import { Avatar } from "@/components/yimy/primitives";

const OUTCOME_OPTIONS = [
  { value: "success", label: "Success (demo)" },
  { value: "business_error", label: "Business error" },
  { value: "technical_error", label: "Timeout / technical error" },
];

function MessageBubble({ message, interactive, onChoose, channelLabel }) {
  if (message.from === "system") {
    return (
      <div className="my-1.5 flex justify-center">
        <p
          className={cn(
            "max-w-[92%] rounded-full px-3 py-1.5 text-center text-[10.5px] leading-snug",
            message.handoff ? "bg-rose-100 text-rose-900" : "bg-[#E2DFD6] text-[#5C5B53]"
          )}
        >
          {message.text}
        </p>
      </div>
    );
  }

  if (message.from === "customer") {
    return (
      <div className="mb-2 flex justify-end">
        <div className="max-w-[86%] rounded-2xl rounded-tr-sm bg-[#D8F3E7] px-3 py-2 text-[12.5px] leading-snug text-[#12372E] shadow-sm">
          {message.text}
        </div>
      </div>
    );
  }

  if (message.from === "action") {
    return (
      <div className="mb-2 flex justify-start">
        <div className="max-w-[92%] rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2">
          <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-emerald-800">
            <Zap className="h-2.5 w-2.5" aria-hidden="true" /> Business action · simulated
          </p>
          <p className="mt-0.5 font-mono text-[10.5px] leading-snug text-emerald-900">{message.text}</p>
        </div>
      </div>
    );
  }

  if (message.from === "ai") {
    return (
      <div className="mb-2 flex justify-start">
        <div className="max-w-[86%] rounded-2xl rounded-tl-sm border border-purple-200 bg-purple-50 px-3 py-2 shadow-sm">
          <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-purple-700">
            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" /> AI answer · mock
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-[#2E1A4A]">{message.text}</p>
          {message.citation && (
            <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-white/70 px-1.5 py-0.5 text-[9.5px] font-medium text-purple-800">
              <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" /> Source: {message.citation}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mb-2 flex justify-start">
      <div className="w-full max-w-[92%]">
        {message.node && (
          <p className="mb-0.5 pl-1 text-[9px] font-medium uppercase tracking-[0.08em] text-[#8A887E]">{message.node}</p>
        )}
        <div className="rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[12.5px] leading-snug text-[#1F1F1B] shadow-sm">
          <p className="whitespace-pre-line">{message.text}</p>
          {message.fallback && (
            <p className="mt-1 border-t border-purple-100 pt-1 text-[10px] text-purple-700">Fallback — no answer found in approved knowledge.</p>
          )}
        </div>
        {message.options?.length > 0 && (
          <div className="mt-1 space-y-1">
            {message.numbered && (
              <p className="px-1 text-[9.5px] text-[#6B6A61]">
                {message.fallback ? `${channelLabel} has no buttons — reply with a number.` : "Numbers work too."}
              </p>
            )}
            {message.options.map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={!interactive}
                onClick={() => onChoose(option.id)}
                className={cn(
                  "flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[12px] font-medium transition-colors",
                  interactive
                    ? "border-teal-200 bg-white text-teal-900 hover:bg-teal-50"
                    : "border-border bg-white/60 text-muted-foreground"
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="flex h-4 w-4 items-center justify-center rounded bg-teal-50 text-[9px] font-bold text-teal-800">
                    {option.number}
                  </span>
                  {option.label}
                </span>
                <span className="font-mono text-[9px] text-muted-foreground">{option.id}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PreviewChat({
  automation,
  nodes,
  channel = "waha",
  onChannelChange,
  actionResults: controlledResults,
  onActionResultsChange,
  aiOutcome: controlledAi,
  onAiOutcomeChange,
  showResultControls = true,
  contactId,
  className,
  framed = false,
  compact = false,
  inboxAvailable,
}) {
  const { application, connections, actions, knowledge, teams, contacts, db, automations } = useYimy();
  const activeNodes = nodes || automation?.nodes || [];
  const contact = contacts.find((c) => c.id === contactId) || contacts[0];
  const connection = connections.find((c) => c.id === application?.connectionId);
  const capabilityKey = channel || connection?.capability || "waha";
  const capability = CAPABILITY_PROFILES[capabilityKey] || CAPABILITY_PROFILES.waha;

  const [localResults, setLocalResults] = useState({});
  const [localAi, setLocalAi] = useState("answer");
  const results = controlledResults ?? localResults;
  const aiOutcome = controlledAi ?? localAi;
  const setResults = (next) => {
    if (onActionResultsChange) onActionResultsChange(next);
    else setLocalResults(next);
  };
  const setAi = (next) => {
    if (onAiOutcomeChange) onAiOutcomeChange(next);
    else setLocalAi(next);
  };

  const aiNode = activeNodes.find((n) => n.type === "ai");
  const collection = knowledge.find((k) => k.id === aiNode?.config.knowledgeId);
  const readySource = collection?.sources?.some((s) => s.status === "ready");
  const aiData = collection && readySource ? db?.aiAnswers?.[collection.id] : null;
  const inboxTeam = inboxAvailable === false ? null : teams.find((t) => t.inboxEnabled) || null;
  const actionKeys = useMemo(
    () => [...new Set(activeNodes.filter((n) => n.type === "action").map((n) => n.config?.actionKey).filter(Boolean))],
    [activeNodes]
  );

  const ctx = useMemo(
    () => ({
      contact: contact || { name: "Priya Nair", fields: {} },
      capability,
      actions,
      actionResults: results,
      inboxTeam,
      aiOutcome,
      knowledge: aiData ? { name: collection.name, ...aiData } : null,
      automations,
    }),
    [contact, capability, actions, results, inboxTeam, aiOutcome, aiData, collection, automations, inboxAvailable]
  );

  const [sim, setSim] = useState(null);
  const [input, setInput] = useState("");
  const [view, setView] = useState("chat");
  const scrollRef = useRef(null);

  const begin = useCallback(
    (text) => {
      const trigger = activeNodes.find((n) => n.type === "trigger");
      const seed = text || trigger?.config?.keywords?.[0] || "Hi";
      setSim(createRun({ nodes: activeNodes, name: automation?.name }, ctx, seed));
      setInput("");
      setView("chat");
    },
    [activeNodes, ctx, automation?.name]
  );

  useEffect(() => {
    begin();
    // Restart only when the channel or automation changes, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, automation?.id]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [sim?.messages?.length, view]);

  const send = (event) => {
    event?.preventDefault();
    const text = input.trim();
    if (!text) return;
    if (!sim || sim.ended) {
      begin(text);
      return;
    }
    if (sim.awaiting) setSim(submitInput(sim, { nodes: activeNodes }, text));
    setInput("");
  };

  const interactive = sim?.awaiting?.type === "choice";
  const lastMessageId = sim?.messages?.[sim.messages.length - 1]?.id;

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden bg-card",
        framed ? "rounded-[28px] border-[6px] border-slate-900 shadow-xl" : "rounded-2xl border border-border",
        className
      )}
    >
      <div className="flex items-center gap-1.5 border-b border-border px-2 py-1.5">
        <div className="flex rounded-lg bg-secondary p-0.5" role="tablist" aria-label="Preview panel">
          <button
            type="button"
            role="tab"
            aria-selected={view === "chat"}
            onClick={() => setView("chat")}
            className={cn("rounded-md px-2 py-1 text-[11px] font-semibold", view === "chat" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
          >
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "why"}
            onClick={() => setView("why")}
            className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold", view === "why" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
          >
            <Info className="h-3 w-3" aria-hidden="true" /> Why
          </button>
        </div>
        <div className="flex-1" />
        {onChannelChange ? (
          <label className="sr-only" htmlFor="preview-channel">
            Preview channel
          </label>
        ) : null}
        {onChannelChange && (
          <select
            id="preview-channel"
            value={capabilityKey}
            onChange={(e) => onChannelChange(e.target.value)}
            className="h-7 max-w-[132px] rounded-md border border-border bg-card px-1.5 text-[10.5px] font-medium text-foreground"
          >
            <option value="waha">WhatsApp · WAHA</option>
            <option value="meta">WhatsApp · Meta</option>
            <option value="web">Web chat</option>
            <option value="sms">SMS fallback</option>
          </select>
        )}
        <button
          type="button"
          onClick={() => begin()}
          className="flex h-7 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Restart preview"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" /> Restart
        </button>
      </div>

      <div className="flex items-center gap-2 bg-[#075E54] px-3 py-2 text-white">
        <Avatar name={contact?.name || "Demo customer"} size="sm" className="bg-white/15 text-white ring-white/20" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-semibold leading-tight">{contact?.name || "Demo customer"}</p>
          <p className="truncate text-[10px] leading-tight text-white/70">
            {capability.label} · simulated
          </p>
        </div>
        <span className="rounded border border-white/25 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white/80">
          Demo
        </span>
      </div>

      <div ref={scrollRef} className="yc-scroll flex-1 overflow-y-auto bg-[#EFEDE7] px-2.5 py-3" role="log" aria-live="polite" aria-label="Simulated conversation">
        {view === "why" ? (
          <div className="space-y-1.5">
            <p className="px-1 pb-1 text-[10.5px] leading-snug text-[#5C5B53]">
              Plain-language trace of the current run. Nothing here leaves the browser.
            </p>
            {(sim?.trace || []).map((entry) => (
              <div key={entry.id} className="rounded-lg border border-border bg-card px-2.5 py-2">
                <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-foreground">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      entry.tone === "green" && "bg-emerald-500",
                      entry.tone === "amber" && "bg-amber-500",
                      entry.tone === "red" && "bg-rose-500",
                      entry.tone === "purple" && "bg-purple-500",
                      entry.tone === "sky" && "bg-sky-500",
                      entry.tone === "violet" && "bg-violet-500",
                      entry.tone === "rose" && "bg-rose-500",
                      entry.tone === "neutral" && "bg-slate-400"
                    )}
                    aria-hidden="true"
                  />
                  {entry.title}
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{entry.text}</p>
              </div>
            ))}
            {!sim?.trace?.length && <p className="px-1 text-[10.5px] text-muted-foreground">No trace yet.</p>}
          </div>
        ) : (
          <>
            {(sim?.messages || []).map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                interactive={interactive && message.id === lastMessageId}
                onChoose={(id) => setSim(chooseOption(sim, { nodes: activeNodes }, id))}
                channelLabel={capability.label}
              />
            ))}
          </>
        )}
      </div>

      {sim?.awaiting && (
        <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-2.5 py-1.5">
          <p className="min-w-0 truncate text-[10px] text-muted-foreground">
            {sim.awaiting.type === "choice" ? "Waiting for a choice — stable option IDs keep old taps mapped." : "Waiting for a reply."}
          </p>
          <button
            type="button"
            onClick={() => setSim(simulateTimeout(sim, { nodes: activeNodes }))}
            className="flex shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-1 text-[10px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <Timer className="h-3 w-3" aria-hidden="true" /> No reply
          </button>
        </div>
      )}

      {showResultControls && (actionKeys.length > 0 || aiNode) && (
        <details className="border-t border-border bg-secondary/40 px-2.5 py-1.5">
          <summary className="cursor-pointer list-none text-[10.5px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ChevronDown className="h-3 w-3" aria-hidden="true" /> Simulate results
            </span>
          </summary>
          <div className="mt-1.5 space-y-1.5 pb-1">
            {actionKeys.map((key) => {
              const action = actions.find((a) => a.key === key);
              return (
                <label key={key} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] text-muted-foreground">{action?.name || key}</span>
                  <select
                    value={results[key] || "success"}
                    onChange={(e) => setResults({ ...results, [key]: e.target.value })}
                    className="h-6 rounded border border-border bg-card px-1 text-[10px]"
                  >
                    {OUTCOME_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            {aiNode && (
              <label className="flex items-center justify-between gap-2">
                <span className="truncate text-[10px] text-muted-foreground">AI answer</span>
                <select
                  value={aiOutcome}
                  onChange={(e) => setAi(e.target.value)}
                  className="h-6 rounded border border-border bg-card px-1 text-[10px]"
                >
                  <option value="answer">Answers from knowledge</option>
                  <option value="no_answer">No answer → fallback</option>
                </select>
              </label>
            )}
            <p className="text-[9.5px] leading-snug text-muted-foreground">Changes apply when you restart the preview.</p>
          </div>
        </details>
      )}

      <form onSubmit={send} className="flex items-center gap-1.5 border-t border-border bg-card px-2 py-2">
        <label htmlFor="preview-input" className="sr-only">
          Message the demo customer sends
        </label>
        <input
          id="preview-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            sim?.ended
              ? "Run finished — type a new message to restart"
              : sim?.awaiting?.type === "choice"
                ? "Tap a choice or type its number"
                : "Type a message…"
          }
          className="h-10 min-w-0 flex-1 rounded-full border border-border bg-secondary/60 px-3 text-[12px] text-foreground placeholder:text-muted-foreground focus:bg-card"
        />
        <button
          type="submit"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#075E54] text-white transition-colors hover:bg-[#064B43] disabled:opacity-40"
          disabled={!input.trim()}
          aria-label="Send message"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}