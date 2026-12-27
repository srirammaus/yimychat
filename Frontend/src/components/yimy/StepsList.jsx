import React, { useMemo } from "react";
import { ChevronRight, ArrowDownRight, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { NODE_TYPES, NODE_TONES, nodeSummary, BRANCH_TONES } from "@/lib/yimy/nodeCatalog";

function buildSequence(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const root = nodes.find((n) => n.type === "trigger") || nodes[0];
  const rows = [];
  const seen = new Set();

  const walk = (id, via, depth) => {
    const node = byId.get(id);
    if (!node) return;
    if (seen.has(id)) {
      if (node.type === "join") return;
      rows.push({ node, via, depth, loop: true });
      return;
    }
    seen.add(id);
    rows.push({ node, via, depth });
    const targets = [];
    if (node.type === "choices") {
      (node.config?.options || []).forEach((opt) => targets.push({ label: opt.label, to: opt.to }));
    }
    (node.branches || []).filter(b => b.key !== "default" || node.config.defaultReply).forEach((b) => targets.push({ label: b.label, to: b.to }));
    targets.forEach((t) => {
      if (t.to) walk(t.to, t.label, Math.min(depth + 1, 5));
    });
  };

  if (root) walk(root.id, null, 0);
  nodes.forEach((n) => {
    if (!seen.has(n.id)) rows.push({ node: n, via: "Not connected", depth: 0 });
  });
  return rows;
}

export default function StepsList({ nodes, selectedId, onSelect }) {
  const rows = useMemo(() => buildSequence(nodes), [nodes]);

  return (
    <div className="space-y-1.5">
      <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
        Every step and branch in order. Tap a step to edit it. Use the workspace canvas on larger screens to drag steps and inspect their sample data.
      </p>
      {rows.map(({ node, via, depth, loop }, index) => {
        const meta = NODE_TYPES[node.type] || NODE_TYPES.message;
        const tone = NODE_TONES[node.type] || NODE_TONES.message;
        const Icon = meta.icon;
        const branchTone = via ? BRANCH_TONES[(node.branchKey || "").toString()] : null;
        return (
          <button
            key={`${node.id}-${index}`}
            type="button"
            onClick={() => !loop && onSelect(node.id)}
            className={cn(
              "flex w-full items-start gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left transition-colors",
              selectedId === node.id ? "border-primary ring-1 ring-primary/20" : "border-border hover:bg-secondary/60",
              loop && "opacity-60"
            )}
            style={{ marginLeft: depth * 10 }}
          >
            <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md", tone.iconWrap)}>
              {loop ? <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> : <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            </span>
            <span className="min-w-0 flex-1">
              {via && (
                <span className={cn("mb-1 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold", branchTone?.chip || "border-slate-200 bg-slate-100 text-slate-700")}>
                  <ArrowDownRight className="h-2.5 w-2.5" aria-hidden="true" /> {via}
                </span>
              )}
              <span className="block truncate text-[12.5px] font-semibold text-foreground">{node.title}</span>
              <span className="mt-0.5 line-clamp-2 block text-[10.5px] leading-snug text-muted-foreground">{nodeSummary(node)}</span>
            </span>
            {!loop && <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
