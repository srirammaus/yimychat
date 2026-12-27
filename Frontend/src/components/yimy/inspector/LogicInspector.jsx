import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, InspectorSection, BranchRows } from "./Fields";

export default function LogicInspector({ node, setConfig, setBranchTarget, ctx }) {
  const config = node.config || {};
  if (node.type === "delay") return <div className="space-y-4"><InspectorSection title="Wait"><div className="grid grid-cols-2 gap-2"><Field label="Amount"><Input type="number" min="1" value={config.amount || 1} onChange={(event) => setConfig({ amount: Number(event.target.value) })}/></Field><Field label="Unit"><Select value={config.unit || "minutes"} onValueChange={(value) => setConfig({ unit: value })}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["minutes", "hours", "days"].map((unit) => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}</SelectContent></Select></Field></div></InspectorSection><InspectorSection title="Outcomes"><BranchRows branches={node.branches || []} nodes={ctx.nodes} setBranchTarget={setBranchTarget}/></InspectorSection></div>;
  const rules = config.rules || [];
  const update = (index, patch) => setConfig({ rules: rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule) });
  return <div className="space-y-4">
    <InspectorSection title="Condition">
      {rules.length > 1 && <Mode label="Match rules" all={config.matchAll !== false}
        change={matchAll => setConfig({ matchAll })}/>}
      {rules.map((rule, index) => {
        const values = rule.values ?? [rule.value ?? ""];
        const save = next => update(index, { values: next, value: next[0] ?? "" });
        const op = rule.operator || "contains";
        return <div key={index} className="grid gap-3 border-b py-3">
          {rules.length > 1 && <div className="flex justify-between text-xs">
            <strong>Rule {index + 1}</strong>
            <button type="button" className="text-red-700" onClick={() => setConfig({ rules: rules.filter((_, i) => i !== index) })}>Remove rule</button>
          </div>}
          <Field label="Field"><Input value={rule.field || ""} onChange={e => update(index, { field: e.target.value })}/></Field>
          <Field label="Operator"><Select value={op} onValueChange={operator => update(index, { operator, valueMode: "any" })}>
            <SelectTrigger><SelectValue/></SelectTrigger><SelectContent>
              {["contains", "equals", "not_equals", "starts_with", "is_set"].map(value =>
                <SelectItem key={value} value={value}>{value.replaceAll("_", " ")}</SelectItem>)}
            </SelectContent>
          </Select></Field>
          {op !== "is_set" && <>
            <Field label="Values" hint="Case is ignored. Press Enter to add another value.">
              <div className="grid gap-2">
                {values.map((value, i) => <div key={i} className="flex items-center gap-2">
                  <Input aria-label={`Value ${i + 1}`} value={value} onChange={e => save(values.map((v, j) => j === i ? e.target.value : v))}
                    onKeyDown={e => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      const group = e.currentTarget.parentElement.parentElement;
                      if (i === values.length - 1) save([...values, ""]);
                      requestAnimationFrame(() => group.querySelectorAll("input")[i+1]?.focus());
                    }}/>
                  {values.length > 1 && <button type="button" aria-label={`Remove value ${i+1}`} className="px-2 text-lg" onClick={() => save(values.filter((_, j) => j !== i))}>&times;</button>}
                </div>)}
                <button type="button" className="justify-self-start text-xs font-medium text-primary" onClick={() => save([...values, ""])}>+ Add value</button>
              </div>
            </Field>
            {values.length > 1 && (op === "not_equals" ? <small>Must differ from every value.</small> :
              <Mode label="Match values" all={rule.valueMode === "all"} change={all => update(index, { valueMode: all ? "all" : "any" })}/>)}
            <Field label="Typo tolerance" hint="Each missing, extra or changed character counts as one typo.">
              <Select value={String(rule.typos ?? 0)} onValueChange={v => update(index, { typos: Number(v) })}>
                <SelectTrigger><SelectValue/></SelectTrigger><SelectContent>
                  <SelectItem value="0">Off</SelectItem><SelectItem value="1">1 typo</SelectItem><SelectItem value="2">2 typos</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </>}
        </div>;
      })}
      <button type="button" className="mt-3 text-xs font-medium text-primary" onClick={() => setConfig({ rules: [...rules, { field: "", operator: "contains", value: "" }] })}>+ Add rule</button>
    </InspectorSection>
    <InspectorSection title="Branches"><BranchRows branches={node.branches || []} nodes={ctx.nodes} setBranchTarget={setBranchTarget}/></InspectorSection>
  </div>;
}

function Mode({ label, all, change }) {
  return <Field label={label}><Select value={all ? "all" : "any"} onValueChange={v => change(v === "all")}>
    <SelectTrigger><SelectValue/></SelectTrigger><SelectContent>
      <SelectItem value="any">Match any</SelectItem><SelectItem value="all">Match all</SelectItem>
    </SelectContent>
  </Select></Field>;
}
