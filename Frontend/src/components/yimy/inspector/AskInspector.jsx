import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, InspectorSection, BranchRows, Note } from "./Fields";

const ANSWER_TYPES = [
  { value: "text", label: "Free text" },
  { value: "email", label: "Email address" },
  { value: "phone", label: "Phone number" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "address", label: "Address" },
  { value: "choice", label: "One of several values" },
];

const RULES = [
  { value: "none", label: "No extra check" },
  { value: "min_length", label: "Minimum length" },
  { value: "exact_length", label: "Exact length" },
  { value: "pattern", label: "Pattern" },
  { value: "date_future", label: "Within the next N days" },
];

export default function AskInspector({ node, setConfig, setBranchTarget, ctx }) {
  const config = node.config;
  const validation = config.validation || { rule: "none", value: "", hint: "" };

  return (
    <div className="space-y-4">
      <InspectorSection title="Question the customer sees">
        <Field label="Question">
          <Textarea value={config.question} onChange={(e) => setConfig({ question: e.target.value })} rows={3} className="text-[12px]" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Answer type">
            <Select value={config.answerType} onValueChange={(v) => setConfig({ answerType: v })}>
              <SelectTrigger className="h-8 text-[11.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ANSWER_TYPES.filter(type => !ctx.capability.live || type.value !== "choice").map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Save answer to">
            <Input
              value={config.saveTo}
              onChange={(e) => setConfig({ saveTo: e.target.value })}
              className="h-8 font-mono text-[11px]"
              list="save-to-fields"
            />
          </Field>
        </div>
        <datalist id="save-to-fields">
          <option value="contact.address" />
          <option value="contact.email" />
          <option value="contact.first_name" />
          <option value="booking_reference" />
          <option value="pickup_day" />
        </datalist>
        <p className="text-[10px] leading-snug text-muted-foreground">
          Use <span className="font-mono">contact.field</span> to save on the contact, or a plain name for a flow variable that later steps can use.
        </p>
      </InspectorSection>

      <InspectorSection title="Validation" hint="A rejected answer re-asks the question instead of continuing.">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Rule">
            <Select value={validation.rule} onValueChange={(v) => setConfig({ validation: { ...validation, rule: v } })}>
              <SelectTrigger className="h-8 text-[11.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RULES.filter(rule => !ctx.capability.live || rule.value !== "pattern").map((rule) => (
                  <SelectItem key={rule.value} value={rule.value}>
                    {rule.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Value">
            <Input
              value={validation.value}
              onChange={(e) => setConfig({ validation: { ...validation, value: e.target.value } })}
              disabled={validation.rule === "none"}
              className="h-8 font-mono text-[11px]"
              placeholder={validation.rule === "pattern" ? "LAU-\\d{4}" : "8"}
            />
          </Field>
        </div>
        <Field label="Helper hint">
          <Input
            value={validation.hint}
            onChange={(e) => setConfig({ validation: { ...validation, hint: e.target.value } })}
            className="h-8 text-[11.5px]"
            placeholder="Street, area and city"
          />
        </Field>
        <Field label="Retry message">
          <Textarea
            value={config.retryMessage}
            onChange={(e) => setConfig({ retryMessage: e.target.value })}
            rows={2}
            className="text-[11.5px]"
          />
        </Field>
        <Field label="Wait for a reply" hint="How long before the no-reply branch runs.">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={1440}
              value={config.timeoutMinutes}
              onChange={(e) => setConfig({ timeoutMinutes: Number(e.target.value) })}
              className="h-8 w-20 text-[11.5px]"
            />
            <span className="text-[11px] text-muted-foreground">minutes</span>
          </div>
        </Field>
      </InspectorSection>

      <InspectorSection title="Branches">
        <BranchRows node={node} nodes={ctx.nodes} onTarget={setBranchTarget} />
      </InspectorSection>

      <Note>
        Answers are saved as conversation data. They are never treated as proof of identity — verification belongs in a business action.
      </Note>
    </div>
  );
}
