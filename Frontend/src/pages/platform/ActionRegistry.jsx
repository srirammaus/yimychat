import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Plug } from "lucide-react";
import { useYimy } from "@/lib/yimy/store";
import { request } from "@/lib/yimy/apiClient";

const base = "/platform/action-registry";
const field = "mt-1 block w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const btn = "inline-flex items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
const panel = "min-w-0 rounded-2xl border bg-card p-5 shadow-sm";
const muted = "text-sm text-muted-foreground";
const post = (path, body) => request(base + path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const list = raw => raw.trim() ? raw.split(",").map(s => s.trim()) : [];

function Token() {
  return <label className="block">Bearer token
    <input required name="token" type="password" autoComplete="new-password" maxLength={4096}
      className={field} placeholder="Token only, without the Bearer prefix" />
    <span className={muted}>Stored encrypted. You can replace it later.</span>
  </label>;
}

function Register({ applicationId, save, close, busy, source, editing }) {
  const spec = source?.spec;
  const [method, setMethod] = useState(spec && !spec.readOnly ? "POST" : "GET");
  const [error, setError] = useState("");
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const outputs = list(data.outputs).map(s => s.split(":").map(t => t.trim()));
    if (outputs.some(pair => pair.length !== 2 || !pair[0] || !["boolean","number","string"].includes(pair[1]))
        || new Set(outputs.map(pair => pair[0])).size !== outputs.length || !outputs.length) {
      setError("Use unique output names followed by a type, for example available:boolean, price:number.");
      return;
    }
    setError("");
    save("", { ...data, previous: editing ? source.id : undefined, application_id:applicationId, readOnly:method === "GET",
      idempotent: data.idempotent === "on", inputs:list(data.inputs), outputs:Object.fromEntries(outputs) },
      editing ? "Version created. Load registered actions and switch workflows when ready." : "Action registered. Load it in Business Actions.").then(ok => { if (ok) close(); });
  }
  return <form className={panel + " space-y-4 text-sm"} onSubmit={submit}>
    <h2 className="text-base font-semibold">{editing ? "Edit API" : source ? "Duplicate API" : "Register an API"}</h2>
    <p className={muted}>{editing ? "Saving generates a new version key. Existing workflows keep their current version. Enter a token for the new version." : "Choose a trusted API and a unique key. Enter a token for this destination."}</p>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label>Action name<input className={field} required name="name" defaultValue={spec?.name} maxLength={100} placeholder="Check coverage" /></label>
      <label>Action key<input className={field} required name="key" readOnly={editing} defaultValue={editing ? source.action_key : ""} pattern="[a-z][a-z0-9_]{0,49}"
        title="Start with a lowercase letter. Use lowercase letters, numbers and underscores." placeholder="check_coverage" /></label>
      <label>Operation<select className={field} value={method} onChange={e => setMethod(e.target.value)}>
        <option value="GET">GET · Read-only lookup</option><option value="POST">POST · Write</option>
      </select></label>
      <label>Public HTTPS URL<input className={field} required name="url" defaultValue={spec?.ref} type="url" maxLength={1024} placeholder="https://api.example.com/coverage" /></label>
      {method === "POST" && <label className="sm:col-span-2">
        <input type="checkbox" name="idempotent" defaultChecked={spec && !spec.readOnly && spec.idempotent} /> This service handles repeated requests with the same Idempotency-Key safely.
      </label>}
      <label>Input names<input className={field} name="inputs" defaultValue={spec?.inputs.join(", ")} placeholder="city" />
        <span className={muted}>Comma-separated names sent as {method === "GET" ? "query parameters" : "JSON strings"}.</span></label>
      <label>Output fields<input className={field} name="outputs" defaultValue={spec && Object.entries(spec.outputs).map(pair => pair.join(":")).join(", ")} required placeholder="available:boolean" />
        <span className={muted}>Top-level JSON fields, e.g. available:boolean, fee:number, area:string.</span></label>
    </div>
    <Token />
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button disabled={busy} className={primary}>{editing ? "Save new version" : "Register action"}</button>
      <button disabled={busy} type="button" className={btn} onClick={close}>Cancel</button>
    </div>
  </form>;
}

function TestPanel({ item, busy, close, save }) {
  const { spec } = item;
  const [values, setValues] = useState(() => Object.fromEntries(spec.inputs.map(name => [name, ""])));
  const [result, setResult] = useState(null);
  const query = new URLSearchParams(values).toString();
  const requestText = spec.readOnly ? "GET " + spec.ref + (query ? "?" + query : "")
    : "POST " + spec.ref + "\n" + JSON.stringify(values, null, 2);
  async function run(e) {
    e.preventDefault();
    if (!spec.readOnly && !window.confirm("Send a real POST to " + spec.ref + "? This may create or change records.")) return;
    setResult(null);
    setResult(await save("/" + item.id + "/preview", { values, confirmWrite: !spec.readOnly }));
  }
  const code = "max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-background p-3 text-xs";
  return <form onSubmit={run} className="space-y-3 rounded-xl bg-secondary/50 p-4">
    <p>Use sample data only. {spec.readOnly ? "This sends a live lookup." : "This POST can change real data. Use a sandbox URL."}</p>
    {spec.inputs.map(name => <label key={name} className="block break-words">{name}
      <input className={field} disabled={busy} required maxLength={2048} value={values[name]}
        onChange={e => { setValues({...values, [name]:e.target.value}); setResult(null); }} />
    </label>)}
    <p className="font-medium">Request preview</p>
    <pre className={code}>{requestText}</pre>
    <div className="flex gap-2">
      <button className={primary} disabled={busy}>{spec.readOnly ? "Run GET" : "Send POST"}</button>
      <button type="button" className={btn} disabled={busy} onClick={close}>Close</button>
    </div>
    {result && <div role="status" className="space-y-2">
      <p className="font-semibold">{result.status ? "HTTP " + result.status : "No HTTP response"} · {result.elapsedMs} ms · {result.passed ? "Outputs verified" : "Test failed"}</p>
      {!result.passed && <p>Check the endpoint, credentials, inputs and declared output types.</p>}
      <pre className={code}>{result.response === null ? "No usable JSON response" : JSON.stringify(result.response, null, 2)}</pre>
    </div>}
  </form>;
}

function Entry({ item, busy, ready, save, history }) {
  const [mode, setMode] = useState("");
  const { spec, enabled, id } = item;
  const path = "/" + id;
  function submit(e) {
    e.preventDefault();
    save(path + "/token", Object.fromEntries(new FormData(e.currentTarget)), "Bearer token replaced.")
      .then(ok => { if (ok) setMode(""); });
  }
  function remove() {
    if (window.confirm("Delete " + item.action_key + "? Its token will be erased. Configuration history and the key remain reserved.")) {
      save(path + "/delete", {}, "Action deleted.");
    }
  }
  const close = () => setMode("");
  function toggle() {
    if (enabled && !window.confirm("Disable " + spec.name + " for this application and remove it from Business Actions?")) return;
    save(path + "/availability", {enabled:!enabled}, enabled ? "Action disabled." : "Action enabled. Load it again in Business Actions.");
  }
  return <li className="min-w-0 space-y-3 py-4 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1 break-words">
        <h3 className="font-semibold">{spec.name}</h3>
        <p className="font-mono text-xs text-muted-foreground">{item.action_key}</p>
      </div>
      <span className="rounded-full bg-secondary px-3 py-1 text-xs">{enabled ? "Enabled" : "Disabled"}</span>
    </div>
    <p className="break-all">{spec.readOnly ? "GET" : "POST"} &middot; {spec.ref}</p>
    <div className={muted + " break-words"}>
      <p>Inputs &middot; {spec.inputs.join(", ") || "None"}</p>
      <p>Outputs &middot; {Object.entries(spec.outputs).map(([k,v]) => k + ":" + v).join(", ")}</p>
      {!spec.readOnly && <p>Automatic retries {spec.idempotent ? "allowed" : "off"}.</p>}
    </div>
    {!mode ? <div className="flex flex-wrap gap-2">
      <button className={btn} disabled={busy || !ready} onClick={() => setMode("edit")}>Edit</button>
      {enabled && <button className={primary} disabled={busy || !ready} onClick={() => setMode("test")}>Test API</button>}
      <button className={btn} disabled={busy || !ready} onClick={() => setMode("copy")}>Duplicate</button>
      <button className={btn} disabled={busy} onClick={() => setMode("history")}>History ({history.length})</button>
      <button className={btn} disabled={busy || !ready} onClick={() => setMode("token")}>Replace token</button>
      <button className={btn} disabled={busy} onClick={toggle}>{enabled ? "Disable" : "Enable"}</button>
      <button className={btn + " text-red-700"} disabled={busy} onClick={remove}>Delete</button>
    </div> : mode === "test" ? <TestPanel {...{item, busy, close, save}} />
      : mode === "history" ? <div className="space-y-3 rounded-xl bg-secondary/50 p-4">
        {history.map(v => <div key={v.id} className="break-all">
          <strong>{v.action_key} · {v.spec.name}</strong> · {new Date(v.created_at).toLocaleString()}
          {v.spec.deleted ? " · Deleted" : v.enabled ? " · Enabled" : " · Disabled"}
          {v.spec.previous && <p>Based on {v.spec.previous}</p>}
          <p>{v.spec.readOnly ? "GET" : "POST"} {v.spec.ref}</p>
          <p>Inputs · {v.spec.inputs.join(", ") || "None"}</p>
          <p>Outputs · {Object.entries(v.spec.outputs).map(pair => pair.join(":")).join(", ")}</p>
          {!v.spec.readOnly && <p>Automatic retries {v.spec.idempotent ? "allowed" : "off"}</p>}
        </div>)}
        <button className={btn} onClick={close}>Close</button>
      </div> : mode === "token" ? <form onSubmit={submit} className="space-y-3 rounded-xl bg-secondary/50 p-4">
        <Token />
        <button disabled={busy} className={primary}>Save token</button>
        <button type="button" disabled={busy} className={btn} onClick={close}>Cancel</button>
      </form> : <Register applicationId={item.application_id} source={item} editing={mode === "edit"} {...{busy, save, close}} />}
  </li>;
}

export default function ActionRegistry() {
  const { application } = useYimy();
  return <Registry key={application?.id} current={application?.id} />;
}

function Registry({ current }) {
  const [data, setData] = useState(null);
  const [selected, select] = useState(current || "");
  const [adding, add] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    request(base).then(result => { if (active) setData(result); })
      .catch(e => { if (active) fail(e.message); });
    return () => { active = false; };
  }, []);
  async function save(path, body, success) {
    setBusy(true);
    notify("");
    fail("");
    try {
      const result = await post(path, body);
      if (path.endsWith("/preview")) return result;
      notify((result.key ? result.key + " · " : "") + success);
      try { setData(await request(base)); }
      catch { fail("Saved. Refresh this page to see the latest changes."); }
      return true;
    } catch (e) { fail(e.message); return false; }
    finally { setBusy(false); }
  }
  const all = data?.entries.filter(item => item.application_id === selected) || [];
  const items = all.filter(v => !v.spec.deleted);
  const family = v => v.spec.family || v.id;
  const versions = item => all.filter(v => family(v) === family(item))
    .sort((a,b) => (b.spec.version || 1) - (a.spec.version || 1));
  const ready = data?.encryption_ready && data.enabled;
  return <main className="mx-auto max-w-4xl space-y-5 pb-10">
    <header>
      <h1 className="text-2xl font-semibold">Action Registry</h1>
      <p className={muted + " mt-1"}>Register an API for one application. Its workspace can then choose Load registered actions in Business Actions.</p>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    {!data ? !error && <p>Loading applications…</p> : <>
      {!ready && <p role="alert">{data.enabled ? "Configure AI_MASTER_ENCRYPTION_KEY on the API and worker to store tokens." : "Business actions are disabled on this server."}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-auto text-sm font-medium">Workspace / application
          <select className={field} disabled={busy || adding} value={selected} onChange={e => {
            select(e.target.value); notify(""); fail("");
          }}>
            <option value="">Choose an application</option>
            {data.applications.map(a => <option key={a.id} value={a.id}>{a.workspace} / {a.name} · {a.id.slice(0,8)}</option>)}
          </select></label>
        {!adding && <button disabled={busy || !ready || !selected} className={primary} onClick={() => {
          add(true); notify(""); fail("");
        }}><Plus size={16}/>Register API</button>}
      </div>
      {adding && <Register applicationId={selected} save={save} busy={busy} close={() => { add(false); fail(""); }} />}
      {selected && <section className={panel}>
        <h2 className="flex items-center gap-2 font-semibold"><Plug size={17}/>Dashboard registrations ({items.length})</h2>
        {!items.length && <p className={muted + " mt-3"}>No APIs registered here yet. Demo and environment actions are managed separately.</p>}
        <ul className="divide-y">{items.map(item => <Entry history={versions(item)} key={item.id} item={item} busy={busy} ready={ready} save={save} />)}</ul>
      </section>}
      {current && selected === current && <Link to="/actions" className="inline-block text-sm font-medium text-primary hover:underline">Open Business Actions &rarr;</Link>}
    </>}
  </main>;
}
