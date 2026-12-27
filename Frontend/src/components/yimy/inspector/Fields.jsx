import React from "react";
import { ArrowRight, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BRANCH_TONES, NODE_TYPES } from "@/lib/yimy/nodeCatalog";

export function Field({ label, hint, children, className, htmlFor }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-[11px] font-semibold text-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-[10.5px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function InspectorSection({ title, hint, action, children, className }) {
  return (
    <section className={cn("space-y-2.5 border-t border-border pt-4 first:border-t-0 first:pt-0", className)}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</h3>
          {hint && <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Note({ tone = "neutral", children }) {
  const tones = {
    neutral: "border-border bg-secondary/60 text-muted-foreground",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    rose: "border-rose-200 bg-rose-50 text-rose-900",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
    purple: "border-purple-200 bg-purple-50 text-purple-900",
  };
  return (
    <p className={cn("flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-[10.5px] leading-snug", tones[tone])}>
      <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function NodeTargetSelect({ value, onChange, nodes, excludeId, id, label }) {
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger id={id} aria-label={label} className="h-8 w-full text-[11.5px]">
        <SelectValue placeholder="Choose a step" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">No next step</SelectItem>
        {nodes
          .filter((n) => n.id !== excludeId && !n.config?.forkId && n.type !== "trigger")
          .map((n) => (
            <SelectItem key={n.id} value={n.id}>
              {n.title} · {(NODE_TYPES[n.type] || {}).label || n.type}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}

export function BranchRows({ node, nodes, onTarget, branches: suppliedBranches, setBranchTarget, only }) {
  const branches = (suppliedBranches || node?.branches || []).filter((b) => !only || only.includes(b.key));
  if (!branches.length) return <p className="text-[10.5px] text-muted-foreground">This step has no branches.</p>;
  return (
    <div className="space-y-2">
      {branches.map((branch) => {
        const tone = BRANCH_TONES[branch.key] || BRANCH_TONES.next;
        return (
          <div key={branch.key} className="rounded-lg border border-border bg-secondary/30 p-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold", tone.chip)}>
                <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" /> {branch.label}
              </span>
              {!branch.to && (branch.key === "timeout" && ["choices","ask"].includes(node?.type)
                ? <span className="text-[9.5px] text-muted-foreground">Ends the run</span>
                : <span className="text-[9.5px] font-medium text-amber-700">Needs a destination</span>)}
            </div>
            <NodeTargetSelect label={branch.label + " destination"} value={branch.to} onChange={(to) => (setBranchTarget || onTarget)(branch.key, to)} nodes={nodes} excludeId={node?.id} />
          </div>
        );
      })}
    </div>
  );
}

export function VariableChips({ onInsert, extra = [] }) {
  const tokens = ["{{first_name}}", "{{full_name}}", ...extra];
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="text-[10px] text-muted-foreground">Insert field:</span>
      {tokens.map((token) => (
        <button
          key={token}
          type="button"
          onClick={() => onInsert(token)}
          className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[9.5px] text-foreground hover:border-primary/40 hover:text-primary"
        >
          {token}
        </button>
      ))}
    </div>
  );
}
