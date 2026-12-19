import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field, InspectorSection, BranchRows, Note } from "./Fields";

const uid = () => `opt_${Math.random().toString(36).slice(2, 9)}`;
export default function ChoiceInspector({ node, setConfig, setBranchTarget, ctx }) {
  const [draft, setDraft] = useState("");
  const config = node.config || {};
  const options = config.options || [];
  const update = (id, patch) => setConfig({ options: options.map((option) => option.id === id ? { ...option, ...patch } : option) });
  const add = () => { if (!draft.trim()) return; setConfig({ options: [...options, { id: uid(), label: draft.trim(), to: null }] }); setDraft(""); };
  return <div className="space-y-4"><InspectorSection title="Question"><Field label="Prompt"><Textarea value={config.question || ""} onChange={(event) => setConfig({ question: event.target.value })}/></Field><Field label="Save selection to"><Input value={config.saveTo || ""} onChange={(event) => setConfig({ saveTo: event.target.value })}/></Field></InspectorSection><InspectorSection title={`Options (${options.length})`}><div className="space-y-2">{options.map((option) => <div key={option.id} className="flex gap-2"><Input value={option.label} onChange={(event) => update(option.id, { label: event.target.value })}/><Button variant="ghost" size="icon" aria-label="Remove option" onClick={() => setConfig({ options: options.filter((item) => item.id !== option.id) })}><Trash2 className="h-4 w-4"/></Button></div>)}<div className="flex gap-2"><Input value={draft} placeholder="New option" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => event.key === "Enter" && (event.preventDefault(), add())}/><Button variant="outline" onClick={add}><Plus className="h-4 w-4"/>Add</Button></div></div></InspectorSection><Note>{ctx.capability.choices === "fallback" ? "Customers reply with the option number." : "Each option can point to a different step."}</Note><InspectorSection title="No reply branch"><BranchRows branches={node.branches || []} nodes={ctx.nodes} setBranchTarget={setBranchTarget}/></InspectorSection></div>;
}

