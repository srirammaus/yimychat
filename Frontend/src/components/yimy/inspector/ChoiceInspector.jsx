import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { localChoice, recognitionIssue } from "@/lib/yimy/choiceRecognition";
import { Field, InspectorSection, BranchRows, NodeTargetSelect, Note } from "./Fields";
import ReplyHandling from "./ReplyHandling";

const uid = () => `opt_${Math.random().toString(36).slice(2, 9)}`;
export default function ChoiceInspector({ node, setConfig, setBranchTarget, ctx }) {
  const [draft, setDraft] = useState("");
  const [sample, setSample] = useState("");
  const config = node.config || {};
  const options = config.options || [];
  const issue = recognitionIssue(config, ctx.aiIntentAvailable);
  const match = localChoice(config, options, sample);
  const update = (id, patch) => setConfig({ options: options.map((option) => option.id === id ? { ...option, ...patch } : option) });
  const add = () => { if (!draft.trim()) return; setConfig({ options: [...options, { id: uid(), label: draft.trim(), to: null }] }); setDraft(""); };
  return <div className="space-y-4">
    <InspectorSection title="Question">
      <Field label="Prompt">
        <Textarea value={config.question || ""} onChange={event => setConfig({question:event.target.value})} />
      </Field>
      <Field label="Save selection to">
        <Input value={config.saveTo || ""} onChange={event => setConfig({saveTo:event.target.value})} />
      </Field>
    </InspectorSection>
    <InspectorSection title={"Options (" + options.length + ")"} hint="Separate aliases with commas. Customers only see the numbered labels.">
      {options.map((option, index) => <div key={option.id} className="min-w-0 space-y-1.5 rounded-lg border p-2">
        <div className="flex gap-2">
          <span className="self-center text-xs font-medium">{index + 1}.</span>
          <Input aria-label={"Option " + (index + 1)} value={option.label}
            onChange={event => update(option.id, {label:event.target.value})} />
          <Button variant="ghost" size="icon" aria-label="Remove option"
            onClick={() => setConfig({options:options.filter(item => item.id !== option.id)})}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        {config.matchAliases !== false && <Input aria-label={"Aliases for option " + (index + 1)}
          className="h-8 text-xs" placeholder="Aliases (optional), e.g. cost, rates"
          value={(option.aliases || []).join(",")} onChange={event => update(option.id, {aliases:event.target.value.split(",")})} />}
        <NodeTargetSelect label={"Option " + (index + 1) + " destination"} value={option.to} nodes={ctx.nodes} excludeId={node.id}
          onChange={to => update(option.id, {to})} />
      </div>)}
      <div className="flex gap-2">
        <Input value={draft} placeholder="New option" onChange={event => setDraft(event.target.value)}
          onKeyDown={event => event.key === "Enter" && (event.preventDefault(), add())} />
        <Button variant="outline" onClick={add}><Plus className="h-4 w-4" />Add</Button>
      </div>
    </InspectorSection>
    <InspectorSection title="Choice recognition" hint="Numbers always work. Labels and aliases match the whole reply, ignoring spaces and capitalization.">
      {[
        ["matchLabels", "1 · Match option labels", "Option A and optionA select the same option."],
        ["matchAliases", "2 · Match aliases", "Add other words or phrases under each option."],
        ["aiIntent", "3 · Recognise choices with AI", ctx.aiIntentAvailable
          ? "Unmatched text, labels and enabled aliases go to the approved AI provider. Use clear labels like Pricing or Booking."
          : "Ask a Superadmin to activate AI and approve this workspace."],
      ].map(([key, title, help]) => <label key={key} className="flex items-start justify-between gap-3">
        <span className="space-y-0.5"><span className="block text-xs font-medium">{title}</span>
          <span className="block text-[11px] leading-snug text-muted-foreground">{help}</span></span>
        <Switch aria-label={title.slice(4)} checked={key === "aiIntent" ? !!config[key] : config[key] !== false}
          disabled={key === "aiIntent" && !ctx.aiIntentAvailable && !config.aiIntent}
          onCheckedChange={value => setConfig({[key]:value})} />
      </label>)}
      {issue && <p role="alert" className="text-xs text-red-700">{issue}</p>}
      <Field label="Test a reply locally" htmlFor="choice-sample" hint="This test never calls AI or sends a message.">
        <Input id="choice-sample" value={sample} placeholder="Try a number, label or alias"
          onChange={event => setSample(event.target.value)} />
      </Field>
      {sample.trim() && !issue && <Note tone={match.option ? "green" : "amber"}>
        {match.option ? "Matched by " + match.via + " → " + match.option.label :
          match.tryAI ? "A live reply would try AI next. If it fails or finds no match, invalid reply handling applies." :
          "No match. Invalid reply handling applies."}
      </Note>}
    </InspectorSection>
    <ReplyHandling node={node} ctx={ctx} setBranchTarget={setBranchTarget} />
    <InspectorSection title="No reply branch">
      <BranchRows node={node} nodes={ctx.nodes} only={["timeout"]} onTarget={setBranchTarget} />
    </InspectorSection>
  </div>;
}
