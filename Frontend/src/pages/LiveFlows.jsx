import { evaluateCondition, previewOperations } from "../lib/yimy/engine";
import { replySummary, DEFAULT_REPLY_MINUTES } from "../lib/yimy/replyHandling";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createNode } from "../lib/yimy/nodeCatalog";
import { useYimy } from "../lib/yimy/store";

export default function LiveFlows() {
  const { automations, connections, createAutomation } = useYimy();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const channels = connections.filter(c => c.steps?.includes("message"));

  async function create(event) {
    event.preventDefault();
    const { name, connection } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      const trigger = createNode("trigger", { connectionId: connection });
      const flow = await createAutomation({ name: name.trim(), connection_id: connection, nodes: [trigger] });
      navigate("/automations/" + flow.id);
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  }

  async function copy(flow, connection) {

    if (!connection) return;
    setBusy(true);
    try {
      const nodes = flow.nodes.map(node => node.type === "trigger"
        ? { ...node, config: { ...node.config, connectionId: connection.id } } : node);
      const draft = await createAutomation({ name: flow.name.slice(0, 110) + " (copy)", connection_id: connection.id, nodes });
      navigate("/automations/" + draft.id);
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Automations</h1>
      <Link className="text-sm font-medium text-primary hover:underline" to="/actions">Business Actions &rarr;</Link>
    </header>
    {channels.length ? <form onSubmit={create} className="flex flex-wrap gap-3">
      <input className="flex-1 rounded-lg border p-3" placeholder="Automation name" name="name" required maxLength={120} />
      <select name="connection" aria-label="Connection" className="rounded-lg border px-3">
        {channels.map(c => <option key={c.id} value={c.id}>{c.label} · {c.status}</option>)}
      </select>
      <button disabled={busy} className="rounded-lg bg-primary px-5 py-3 text-primary-foreground">Create automation</button>
    </form> : <Link className="block text-primary underline" to="/channels">Connect a supported channel to create your first automation</Link>}
    {error && <p role="alert">{error}</p>}
    {automations.map(flow => <div key={flow.id}><Link to={"/automations/" + flow.id}
      className="flex justify-between rounded-xl border bg-card p-5 hover:border-primary">
      <strong>{flow.name}</strong><span>{flow.nodes.length} steps · {flow.published_version_id ? "Published version available" : "Draft"}</span>
    </Link>
      {channels.filter(c => c.connected && c.id !== flow.connection_id &&
        (!channels.some(x => x.id === flow.connection_id) ||
          (c.provider === "meta" && c.channel === "instagram" &&
            connections.some(x => x.id === flow.connection_id && x.provider === "instagrapi")))).map(c =>
        <button key={c.id} className="mr-4 text-sm text-primary" disabled={busy} onClick={() => copy(flow, c)}>Copy draft to {c.label}</button>)}
    </div>)}
  </section>;
}

export function DraftPreview({ nodes }) {
  const [outcome, setOutcome] = useState("success");
  const [variables, setVariables] = useState({});
  const trace = previewOperations(nodes, outcome);
  return <div className="h-full space-y-3 overflow-y-auto rounded-lg bg-secondary p-4">
    <h3 className="font-semibold">Draft messages</h3>
    {nodes.filter(n => n.type === "condition").map(node => (
      <section key={node.id} className="space-y-2 rounded-xl border bg-card p-3 text-xs">
        <strong>{node.title} &middot; Sample answers</strong>
        {[...new Set(node.config.rules.map(rule => rule.field))].map(field =>
          <label key={field} className="block">{field}
            <input className="mt-1 block w-full rounded border bg-background p-2"
              value={variables[field] ?? ""} onChange={e => setVariables({...variables, [field]: e.target.value})}/>
          </label>)}
        <p>Branch: {evaluateCondition(node, {variables}, {}) ? "Yes" : "No"}</p>
      </section>
    ))}
    {trace.length > 0 && <section className="rounded-xl border bg-card p-3 text-xs">
      <label>Simulated action outcomes
        <select className="my-2 block w-full rounded border bg-card p-2" value={outcome} onChange={e => setOutcome(e.target.value)}>
          {["success","business_error","technical_error","timeout"].map(v =>
            <option key={v} value={v}>{v.replaceAll("_", " ")}</option>)}
        </select>
      </label>
      <p className="text-muted-foreground">Preview only. No services are called.</p>
      {trace.map((line,i) => <p key={i} className="mt-2">{line}</p>)}
    </section>}
    {nodes.filter(n => ["message", "choices", "ask"].includes(n.type)).map(({ id, config }) =>
      <div key={id} className="whitespace-pre-wrap rounded-xl bg-card p-3">
        {config.question}
        {config.blocks?.map(b => <p key={b.id}>{b.text}</p>)}
        {config.options?.map((o, index) => <p key={o.id}>{index + 1}. {o.label}</p>)}
        {config.question && <div className="mt-2 border-t pt-2 text-xs text-muted-foreground">
          {config.options && <p>Accepts numbers{config.matchLabels !== false && ", labels"}
            {config.matchAliases !== false && config.options.some(o => o.aliases?.some(a => a.trim())) && ", aliases"}
            {config.aiIntent && ". AI checks unmatched text in live chats."}</p>}
          <p>{replySummary(config)}</p>
          {config.invalidReplyMode !== "branch" && config.retryMessage && <p>Retry · {config.retryMessage}</p>}
          <p>No reply in {config.timeoutMinutes ?? DEFAULT_REPLY_MINUTES} min</p>
        </div>}
      </div>)}
  </div>;
}

