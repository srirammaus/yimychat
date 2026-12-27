import React, { useState } from "react";
import { Plus, X, Sparkles, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Field, InspectorSection, BranchRows, Note } from "./Fields";
import { StatusPill } from "@/components/yimy/primitives";

export default function TriggerInspector({ node, update, setConfig, setBranchTarget, ctx }) {
  const [draft, setDraft] = useState("");
  const config = node.config;
  const connection = ctx.connections.find((c) => c.id === config.connectionId);

  const addKeyword = () => {
    const value = draft.trim();
    if (!value) return;
    const keywords = [...new Set([...(config.keywords || []), value])];
    setConfig({ keywords });
    setDraft("");
  };

  return (
    <div className="space-y-4">
      <InspectorSection title="Trigger phrases" hint="Customers type these to start the automation.">
        <div className="space-y-1.5">
          {(config.keywords || []).map((keyword, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <Input
                data-step-editor=""
                aria-label={`Trigger phrase ${index + 1}`}
                className="h-8 text-xs"
                value={keyword}
                onChange={event => setConfig({
                  keywords: config.keywords.map((value, i) => i === index ? event.target.value : value),
                })}
                onBlur={() => {
                  const cleaned = [...new Set(config.keywords.map(value => value.trim()).filter(Boolean))];
                  if (cleaned.length !== config.keywords.length || keyword !== keyword.trim()) {
                    setConfig({ keywords: cleaned });
                  }
                }}
              />
              <button type="button"
                onClick={() => setConfig({ keywords: config.keywords.filter((_, i) => i !== index) })}
                className="rounded-md p-2 text-muted-foreground hover:bg-rose-50 hover:text-rose-600"
                aria-label={`Remove phrase ${keyword}`}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
          {!(config.keywords || []).length && <p className="text-[10.5px] text-muted-foreground">No phrases yet.</p>}
        </div>
        <div className="flex gap-1.5">
          <Input
            data-step-editor=""
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addKeyword();
              }
            }}
            placeholder="e.g. book pickup"
            className="h-8 text-[12px]"
            aria-label="Add trigger phrase"
          />
          <Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={addKeyword}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Add phrase</span>
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {["hi", "hello"].map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setConfig({ keywords: [...new Set([...(config.keywords || []), suggestion])] })}
              className="rounded-full border border-dashed border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:border-primary/40 hover:text-primary"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      </InspectorSection>

      <InspectorSection title="When this runs">
        <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
          <div>
            <p className="text-[11.5px] font-semibold text-foreground">Trigger enabled</p>
            <p className="text-[10px] text-muted-foreground">Disabled triggers ignore every message.</p>
          </div>
          <Switch checked={config.enabled} onCheckedChange={(v) => setConfig({ enabled: v })} aria-label="Enable trigger" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Priority" hint="Lower number runs first">
            <Input
              type="number"
              min={1}
              max={20}
              value={config.priority}
              onChange={(e) => setConfig({ priority: Number(e.target.value) })}
              className="h-8 text-[12px]"
            />
          </Field>
          <Field label="Match style">
            <Select value={config.match} onValueChange={(v) => setConfig({ match: v })}>
              <SelectTrigger className="h-8 text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="contains">Contains</SelectItem>
                <SelectItem value="equals">Equals</SelectItem>
                <SelectItem value="whole_word">Whole word</SelectItem>
                <SelectItem value="starts_with">Begins with</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
      </InspectorSection>

      <InspectorSection title="Channel connection" hint="The channel is where customers message; the connection is the account serving it.">
        <Select disabled={ctx.capability.live} value={config.connectionId || ""} onValueChange={(v) => setConfig({ connectionId: v })}>
          <SelectTrigger className="h-9 text-[12px]">
            <SelectValue placeholder="Pick a connection" />
          </SelectTrigger>
          <SelectContent>
            {ctx.connections.map((conn) => (
              <SelectItem key={conn.id} value={conn.id}>
                {conn.label} · {conn.account}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {connection && (
          <div className="flex items-center justify-between rounded-lg border border-border px-2.5 py-2">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-foreground">{connection.label}</p>
              <p className="truncate text-[10px] text-muted-foreground">{connection.provider || connection.label}</p>
            </div>
            <StatusPill tone={connection.status === "connected" ? "green" : connection.status === "planned" ? "neutral" : "amber"}>
              {connection.status === "connected" ? "Connected" : connection.status === "planned" ? "Planned" : "Preview"}
            </StatusPill>
          </div>
        )}
        {connection && connection.status !== "connected" && (
          <Note tone="amber">
            This connection is not live yet. Publishing a flow on it is blocked until a workspace session is connected.
          </Note>
        )}
      </InspectorSection>

      <InspectorSection title="Understanding">
        <div className="flex items-start justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-[11.5px] font-semibold text-foreground">
              <Sparkles className="h-3 w-3 text-purple-600" aria-hidden="true" /> Recognise intent with AI
            </p>
            <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
              {ctx.capability.live && !ctx.aiIntentAvailable ? "Ask a Superadmin to activate AI and approve this workspace." :
                "This checks unmatched opening messages. Each Offer choices step has its own AI switch."}
            </p>
          </div>
          <Switch disabled={ctx.capability.live && !ctx.aiIntentAvailable && !config.aiIntent} checked={!!config.aiIntent} onCheckedChange={(v) => setConfig({ aiIntent: v })} aria-label="Recognise intent with AI" />
        </div>
        {ctx.capability.live && config.aiIntent && <div className="space-y-3 rounded-lg border p-3">
          <Field label="Intent name"><Input aria-label="Intent name" maxLength={64} value={config.intentName || ""}
            placeholder="Pickup booking" onChange={e=>setConfig({intentName:e.target.value})}/></Field>
          <Field label="When to start this flow"><textarea aria-label="Intent description" maxLength={300}
            className="w-full rounded-lg border bg-background p-2 text-xs" value={config.intentDescription || ""}
            placeholder="The customer wants a laundry pickup." onChange={e=>setConfig({intentDescription:e.target.value})}/></Field>
          <Field label="Examples" hint="One per line, up to five. Use fictional examples without personal details.">
            <textarea className="w-full rounded-lg border bg-background p-2 text-xs" aria-label="Intent examples"
              value={(config.intentExamples || []).join("\n")} placeholder="Can you collect my clothes?"
              onChange={e=>setConfig({intentExamples:e.target.value.split("\n")})}/>
          </Field>
          <p className="text-xs text-muted-foreground">A recognized intent uses the Keyword matched destination. If no intent matches, the best available default reply runs. Without a default, no message is sent.</p>
        </div>}
        <div className="flex items-start justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-[11.5px] font-semibold text-foreground">Default reply for anything else</p>
            <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">Send the “No match” branch instead of staying silent.</p>
          </div>
          <Switch checked={config.defaultReply} onCheckedChange={(v) => setConfig({ defaultReply: v })} aria-label="Enable default reply" />
        </div>
      </InspectorSection>

      <InspectorSection title="Branches" hint="Choose the next step for each outcome.">
        {!config.defaultReply && <p className="text-xs text-muted-foreground">No match is inactive while Default reply is off.</p>}
        <BranchRows node={node} nodes={ctx.nodes} onTarget={setBranchTarget} />
        {!config.enabled && (
          <p className="flex items-center gap-1 text-[10.5px] font-medium text-amber-800">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Disabled triggers block publishing.
          </p>
        )}
      </InspectorSection>
    </div>
  );
}


