import React, { useState } from "react";
import { Trash2, Copy, AlertTriangle, Check } from "lucide-react";
import { useYimy } from "@/lib/yimy/store";
import { NODE_TYPES, NODE_TONES, REQUIREMENT_LABELS } from "@/lib/yimy/nodeCatalog";
import { demo } from "@/lib/yimy/apiClient";
import { CAPABILITY_PROFILES } from "@/lib/yimy/mockData";
import { cn } from "@/lib/utils";
import TriggerInspector from "./TriggerInspector";
import MessageInspector from "./MessageInspector";
import ChoiceInspector from "./ChoiceInspector";
import AskInspector from "./AskInspector";
import LogicInspector from "./LogicInspector";
import ParallelInspector from "./ParallelInspector";
import ActionInspector from "./ActionInspector";
import AiInspector from "./AiInspector";
import HandoffInspector from "./HandoffInspector";
import MiscInspector from "./MiscInspector";

const EDITORS = {
  trigger: TriggerInspector,
  message: MessageInspector,
  choices: ChoiceInspector,
  ask: AskInspector,
  condition: LogicInspector,
  delay: LogicInspector,
  action: ActionInspector,
  ai: AiInspector,
  handoff: HandoffInspector,
  startAutomation: MiscInspector,
  end: MiscInspector,
};

export default function Inspector({ node, nodes, automationId, onUpdate, onDelete, onDuplicate }) {
  const { aiIntentAvailable, application, connections, actions, knowledge, teams, automations } = useYimy();
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!node) return null;

  const meta = NODE_TYPES[node.type] || NODE_TYPES.message;
  const tone = NODE_TONES[node.type] || NODE_TONES.message;
  const Icon = meta.icon;
  const connection = connections.find((c) => c.id === (automations.find(a => a.id === automationId)?.connection_id || application?.connectionId));
  const capability = demo ? CAPABILITY_PROFILES[connection?.capability || "waha"] : {
    label: connection?.label, live: true, choices: connection?.choices,
    supported: Object.fromEntries(Object.entries(connection?.content || {}).map(([key, mode]) => [key, mode === "native"])),
  };
  const Editor = !demo && ["background","fork","action","join"].includes(node.type)
    ? ParallelInspector : EDITORS[node.type] || MiscInspector;
  const ctx = {
    aiIntentAvailable,
    nodes,
    connections,
    actions,
    knowledge,
    teams,
    automations,
    automationId,
    capability,
    connection,
    update: onUpdate,
  };

  const setConfig = (patch) => onUpdate({ config: { ...node.config, ...patch } });
  const setBranchTarget = (key, to) =>
    onUpdate({ branches: (node.branches || []).map((b) => (b.key === key ? { ...b, to } : b)) });

  const missing = (meta.requires || []).filter((req) => {
    if (req === "channel") return !connection || connection.status !== "connected";
    if (req === "action") return !node.config.actionKey || !actions.some((a) => a.key === node.config.actionKey && a.status === "configured");
    if (req === "knowledge") return !node.config.knowledgeId || !knowledge.find((k) => k.id === node.config.knowledgeId)?.sources.some((s) => s.status === "ready");
    if (req === "inbox") return !teams.find((t) => t.id === node.config.teamId && t.inboxEnabled);
    return false;
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide", tone.chip)}>
            <Icon className="h-2.5 w-2.5" aria-hidden="true" /> {meta.label}
          </span>
          <span className="font-mono text-[9px] text-muted-foreground">{node.id}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onDuplicate(node.id)}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="Duplicate step"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {node.type !== "trigger" && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-rose-50 hover:text-rose-700"
                aria-label="Delete step"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <label htmlFor="node-title" className="sr-only">
          Step name
        </label>
        <input
          id="node-title"
          value={node.title}
          onChange={(e) => onUpdate({ title: e.target.value })}
          className="mt-1.5 w-full border-0 bg-transparent p-0 font-display text-[15px] font-semibold leading-tight text-foreground focus:outline-none"
        />
        {confirmDelete && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5">
            <p className="text-[10.5px] font-medium text-rose-900">{node.config.forkId || node.type === "fork" ? "Delete the entire parallel group?" : "Delete this step?"} Undo is available.</p>
            <div className="flex gap-1">
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-900 hover:bg-rose-100">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(node.id);
                  setConfirmDelete(false);
                }}
                className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700"
              >
                Delete
              </button>
            </div>
          </div>
        )}
        {missing.length > 0 && (
          <p className="mt-2 flex items-start gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] leading-snug text-amber-900">
            <AlertTriangle className="mt-0.5 h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            {missing.map((m) => REQUIREMENT_LABELS[m]).join(" · ")}
          </p>
        )}
      </div>

      <div className="yc-scroll flex-1 overflow-y-auto px-4 py-4">
        {!demo && node.type !== "trigger" && !connection?.steps?.includes(node.type) &&
          <p role="alert" className="mb-3 text-sm text-amber-800">This channel no longer supports this step. Replace it before publishing.</p>}
        <Editor node={node} update={onUpdate} setConfig={setConfig} setBranchTarget={setBranchTarget} ctx={ctx} />
      </div>

      <div className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-[10px] text-muted-foreground">
        <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" /> Changes save automatically to the draft
      </div>
    </div>
  );
}


