import React from "react";
import { Trash2, AlertTriangle, MessageSquare } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, InspectorSection, BranchRows, VariableChips, Note } from "./Fields";
import { CONTENT_TYPES } from "@/lib/yimy/nodeCatalog";

const MEDIA_KINDS = ["image", "document", "video", "audio", "location"];
const uid = () => `b_${Math.random().toString(36).slice(2, 7)}`;

export default function MessageInspector({ node, setConfig, setBranchTarget, ctx }) {
  const blocks = node.config.blocks || [];
  const setBlocks = (next) => setConfig({ blocks: next });

  const addBlock = (kind) => {
    if (!kind) return;
    setBlocks([
      ...blocks,
      {
        id: uid(),
        kind,
        text: kind === "text" ? "New message…" : "",
        url: MEDIA_KINDS.includes(kind) ? "https://example.com/demo-file" : undefined,
      },
    ]);
  };

  const updateBlock = (id, patch) => setBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const removeBlock = (id) => setBlocks(blocks.filter((b) => b.id !== id));

  const outputTokens = [
    ...new Set(
      (ctx.actions || []).flatMap((a) => Object.keys(a.outputs || {}).map((key) => `{{${a.key}.${key}}}`))
    ),
  ].slice(0, 6);

  return (
    <div className="space-y-4">
      <InspectorSection title="Customer sees" hint={`Sent on ${ctx.capability.label}.`}>
        <div className="rounded-xl bg-[#EFEDE7] p-2.5">
          <div className="max-w-[95%] rounded-xl rounded-tl-sm bg-white px-2.5 py-2 text-[11.5px] leading-snug text-[#1F1F1B] shadow-sm">
            <p className="whitespace-pre-line">
              {blocks
                .map((b) => (b.kind === "text" ? b.text : `[${b.kind.replace("_", " ")}] ${b.text || ""}`))
                .join("\n") || "No content yet."}
            </p>
          </div>
        </div>
      </InspectorSection>

      <InspectorSection title="Content blocks" hint="Mix text with media where the connection supports it.">
        <div className="space-y-2">
          {blocks.map((block, index) => {
            const supported = ctx.capability.supported[block.kind] !== false;
            return (
              <div key={block.id} className="rounded-lg border border-border bg-secondary/25 p-2">
                <div className="flex items-center justify-between gap-2">
                  <Select value={block.kind} onValueChange={(v) => updateBlock(block.id, { kind: v })}>
                    <SelectTrigger className="h-7 w-[140px] text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTENT_TYPES.filter(t => !ctx.capability.live || ctx.capability.supported[t.key]).map((type) => (
                        <SelectItem key={type.key} value={type.key}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-1">
                    <span className="text-[9.5px] text-muted-foreground">Block {index + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeBlock(block.id)}
                      className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-rose-50 hover:text-rose-700"
                      aria-label={`Remove content block ${index + 1}`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {MEDIA_KINDS.includes(block.kind) && (
                  <Input
                    value={block.url || ""}
                    onChange={(e) => updateBlock(block.id, { url: e.target.value })}
                    placeholder="Demo media URL"
                    className="mt-1.5 h-7 font-mono text-[10.5px]"
                    aria-label="Demo media URL"
                  />
                )}
                <Textarea
                  data-step-editor=""
                  aria-label={`Message text ${index + 1}`}
                  value={block.text || ""}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  rows={block.kind === "text" ? 3 : 2}
                  placeholder={block.kind === "text" ? "Write the message…" : "Caption (optional)"}
                  className="mt-1.5 text-[12px]"
                />
                {!supported && (
                  <p className="mt-1.5 flex items-start gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-1 text-[10px] leading-snug text-amber-900">
                    <AlertTriangle className="mt-0.5 h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    {ctx.capability.notes?.[block.kind] || `${block.kind.replace("_", " ")} is not supported here. Customers get the text fallback instead.`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <Select value="" onValueChange={addBlock}>
          <SelectTrigger className="h-8 text-[11.5px]">
            <SelectValue placeholder="+ Add a content block" />
          </SelectTrigger>
          <SelectContent>
            {CONTENT_TYPES.filter(t => !ctx.capability.live || ctx.capability.supported[t.key]).map((type) => (
              <SelectItem key={type.key} value={type.key}>
                {type.label}
                {ctx.capability.supported[type.key] === false ? " · fallback only" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <VariableChips
          extra={outputTokens}
          onInsert={(token) => {
            const last = blocks[blocks.length - 1];
            if (last) updateBlock(last.id, { text: `${last.text || ""}${token}` });
          }}
        />
        <p className="text-[10px] leading-snug text-muted-foreground">
          Fields from a business action (like <span className="font-mono">{"{{booking_reference}}"}</span>) are filled from the action result at send time.
        </p>
      </InspectorSection>

      <InspectorSection title="After this message">
        <BranchRows node={node} nodes={ctx.nodes} onTarget={setBranchTarget} />
      </InspectorSection>

      <Note>
        <span className="flex items-center gap-1">
          <MessageSquare className="h-3 w-3" aria-hidden="true" /> Plain text is available on every channel. Rich content depends on the connection's capability profile.
        </span>
      </Note>
    </div>
  );
}
