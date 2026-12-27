import { Field, InspectorSection, BranchRows } from "./Fields";
import { configure, groupFor } from "@/lib/yimy/parallel";

const input = "w-full rounded-lg border bg-card p-2 text-xs";
export default function ParallelInspector({ node, setConfig, setBranchTarget, ctx, update }) {
  const cfg = node.config;
  const lane = node.type === "action" && cfg.forkId;
  const background = node.type === "background";
  const options = ctx.actions.filter(a => lane ? a.readOnly : !background || a.readOnly || a.idempotent);
  const spec = options.find(a => a.key === cfg.actionKey);
  const fields = ctx.nodes.flatMap(n => {
    if (["ask","choices"].includes(n.type)) return [n.config.saveTo];
    if (n.type !== "action" || n.id === node.id || (lane && n.config.forkId === lane)) return [];
    const action = ctx.actions.find(a => a.key === n.config.actionKey);
    return Object.keys(action?.outputs || {}).map(key => n.config.saveTo + "." + key);
  }).filter(Boolean);
  const isFork = node.type === "fork";
  const isJoin = node.type === "join";
  return <div className="space-y-4">
    {isFork && <InspectorSection title="Parallel lookups" hint="Select each lane on the canvas to configure its lookup. All lanes start together.">
      <Field label="Number of lanes">
        <select className={input} aria-label="Number of lanes" value={node.branches.length} onChange={e => {
          const count = Number(e.target.value);
          if (count > node.branches.length || window.confirm("Remove the last lanes and their settings?")) update({ laneCount: count });
        }}>{[2,3,4].map(i => <option key={i}>{i}</option>)}</select>
      </Field>
      {groupFor(ctx.nodes, node).slice(1,-1).map((n,i) =>
        <p key={n.id} className="rounded-lg border p-2 text-xs">Lane {i+1} / {n.title} / {n.config.saveTo}</p>)}
    </InspectorSection>}
    {!isJoin && !isFork && <InspectorSection title={lane ? "Read-only lane" : background ? "Background task" : "Business action"}
      hint={background ? "The workflow continues immediately. This task cannot change the conversation." :
        lane ? "This lane returns its result to the paired join." : "The workflow waits for the result."}>
      <select aria-label="Operation" className={input} value={cfg.actionKey} onChange={e => {
        const selected = options.find(a => a.key === e.target.value);
        update(configure(node, selected, cfg.saveTo));
      }}>
        {!spec && <option value={cfg.actionKey}>Select an approved operation</option>}
        {options.map(a => <option value={a.key} key={a.key}>{a.name}</option>)}
      </select>
      {spec?.fixture && <p className="text-xs text-amber-800">Demo data only. No external service is contacted.</p>}
      {spec?.inputs.map(name => <Field key={name} label={"Input / " + name} hint="Use the saved variable name without braces.">
        <input aria-label={"Input " + name} list={"fields-" + node.id} className={input}
          value={cfg.inputMap.find(m => m.name === name)?.from || ""}
          onChange={e => setConfig({ inputMap: spec.inputs.map(k => ({ name:k,
            from: k === name ? e.target.value : cfg.inputMap.find(m => m.name === k)?.from || "" })) })} />
      </Field>)}
      <datalist id={"fields-" + node.id}>{[...new Set(fields)].map(f => <option value={f} key={f}/>)}</datalist>
      {!background && <Field label="Result name">
        <input className={input} aria-label="Result name" value={cfg.saveTo || ""} onChange={e => setConfig({ saveTo:e.target.value })}/>
        {Object.entries(spec?.outputs || {}).map(([key,type]) =>
          <p key={key} className="break-words text-xs text-primary">{"{{" + cfg.saveTo + "." + key + "}}"} / {type}</p>)}
      </Field>}
    </InspectorSection>}
    {!lane && !isJoin && <Field label="Deadline in seconds" hint="Between 1 and 120 seconds">
      <input type="number" min="1" max="120" className={input} value={cfg.timeoutSeconds ?? 20}
        onChange={e => setConfig({timeoutSeconds:Number(e.target.value)})}/>
    </Field>}
    {!isFork && !lane && <InspectorSection title={isJoin ? "Join outcomes" : "Next steps"}
      hint={isJoin ? "Wait for every lane or the deadline. Connect all four outcomes. They can share a destination." : ""}>
      <BranchRows node={node} nodes={ctx.nodes} onTarget={setBranchTarget}/>
    </InspectorSection>}
  </div>;
}
