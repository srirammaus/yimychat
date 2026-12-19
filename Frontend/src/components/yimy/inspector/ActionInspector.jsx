import React from "react";
import { Link } from "react-router-dom";
import { ExternalLink, KeyRound, Timer, Copy } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, InspectorSection, BranchRows, Note } from "./Fields";
import { StatusPill } from "@/components/yimy/primitives";
import { actionStatus } from "@/lib/yimy/labels";

export default function ActionInspector({ node, setConfig, setBranchTarget, ctx }) {
  const action = ctx.actions.find((a) => a.key === node.config.actionKey);
  const map = node.config.inputMap || [];
  const flowVariables = [
    ...new Set([
      "contact.address",
      "contact.first_name",
      "contact.email",
      ...ctx.nodes.map((n) => n.config?.saveTo).filter(Boolean),
    ]),
  ];

  const setInput = (name, from) => {
    const existing = map.find((m) => m.name === name);
    const next = existing ? map.map((m) => (m.name === name ? { ...m, from } : m)) : [...map, { name, from }];
    setConfig({ inputMap: next });
  };

  const status = action ? actionStatus[action.status] : null;

  return (
    <div className="space-y-4">
      <InspectorSection title="Named action" hint="Configured once by a technical implementer. No URLs or secrets in the flow.">
        <Select value={node.config.actionKey || ""} onValueChange={(v) => setConfig({ actionKey: v })}>
          <SelectTrigger className="h-9 text-[12px]">
            <SelectValue placeholder="Choose a business action" />
          </SelectTrigger>
          <SelectContent>
            {ctx.actions.map((a) => (
              <SelectItem key={a.key} value={a.key}>
                {a.name} · {a.key}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {!action && (
          <Note tone="amber">
            No action selected. Ask your implementer to configure one in Business Actions, then pick it here.
          </Note>
        )}

        {action && (
          <>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2">
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-semibold text-foreground">{action.name}</p>
                <p className="truncate text-[10px] text-muted-foreground">{action.system} · {action.method} {action.path}</p>
              </div>
              <StatusPill tone={status.tone}>{status.label}</StatusPill>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5">
                <Timer className="h-2.5 w-2.5" aria-hidden="true" /> {action.timeoutSeconds}s timeout
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5">
                {action.retry} retry
              </span>
              {action.idempotent && (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
                  <KeyRound className="h-2.5 w-2.5" aria-hidden="true" /> idempotent write
                </span>
              )}
            </div>
            {action.status === "needs_setup" && (
              <Note tone="amber">
                This action is missing its credentials or field mapping, so publishing is blocked until an implementer finishes it.
              </Note>
            )}
            {action.status === "demo_only" && (
              <Note tone="amber">Demo responses only. Real results need an approved connection in Business Actions.</Note>
            )}
          </>
        )}
      </InspectorSection>

      {action && (
        <InspectorSection title="Fill its inputs" hint="Map each expected input to a flow value.">
          <div className="space-y-2">
            {action.inputs.map((input) => {
              const mapped = map.find((m) => m.name === input.name)?.from || "";
              return (
                <div key={input.name} className="grid grid-cols-[1fr_1fr] items-center gap-1.5">
                  <span className="truncate font-mono text-[10.5px] text-muted-foreground">{input.name}</span>
                  <Select value={mapped || "none"} onValueChange={(v) => setInput(input.name, v === "none" ? "" : v)}>
                    <SelectTrigger className="h-7 text-[10.5px]">
                      <SelectValue placeholder="Choose value" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not mapped</SelectItem>
                      {flowVariables.map((variable) => (
                        <SelectItem key={variable} value={variable}>
                          {variable}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            })}
            {!action.inputs.length && <p className="text-[10.5px] text-muted-foreground">This action takes no inputs.</p>}
          </div>
        </InspectorSection>
      )}

      {action && (
        <InspectorSection title="Fields you can use afterwards" hint="Only approved output fields are exposed to messages and conditions.">
          <div className="flex flex-wrap gap-1.5">
            {action.outputs.map((output) => (
              <button
                key={output.key}
                type="button"
                onClick={() => navigator.clipboard?.writeText(`{{${output.key}}}`)}
                className="inline-flex items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:border-primary/40"
                title="Copy field"
              >
                {`{{${output.key}}}`}
                <Copy className="h-2.5 w-2.5 text-muted-foreground" aria-hidden="true" />
              </button>
            ))}
          </div>
        </InspectorSection>
      )}

      <InspectorSection title="Result branches" hint="Success, business error and technical error each go somewhere.">
        <BranchRows node={node} nodes={ctx.nodes} onTarget={setBranchTarget} />
      </InspectorSection>

      <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-2.5 py-2">
        <p className="text-[10px] leading-snug text-muted-foreground">
          API address, auth and field mapping live in Business Actions. Secrets are never shown here.
        </p>
        <Link to="/actions" className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-primary hover:underline">
          Open <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}