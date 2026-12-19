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

  async function copy(flow) {
    const connection = channels.find(item => item.connected);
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
    <h1 className="text-2xl font-semibold">Automations</h1>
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
      {!channels.some(c => c.id === flow.connection_id) && channels.some(c => c.connected) &&
        <button className="text-sm text-primary" disabled={busy} onClick={() => copy(flow)}>Copy draft to connected number</button>}
    </div>)}
  </section>;
}

export function DraftPreview({ nodes }) {
  return <div className="h-full space-y-3 overflow-y-auto rounded-lg bg-secondary p-4">
    <h3 className="font-semibold">Draft messages</h3>
    {nodes.filter(n => ["message", "choices", "ask"].includes(n.type)).map(({ id, config }) =>
      <div key={id} className="whitespace-pre-wrap rounded-xl bg-card p-3">
        {config.question}
        {config.blocks?.map(b => <p key={b.id}>{b.text}</p>)}
        {config.options?.map((o, index) => <p key={o.id}>{index + 1}. {o.label}</p>)}
      </div>)}
  </div>;
}

