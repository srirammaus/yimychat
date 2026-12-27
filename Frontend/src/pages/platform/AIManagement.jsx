import { useEffect, useState } from "react";
import { Cpu, Plus, RefreshCw, FlaskConical, ShieldCheck, History } from "lucide-react";
import { useYimy } from "@/lib/yimy/store";
import { request } from "@/lib/yimy/apiClient";

const base = "/platform/ai";
const field = "mt-1 block w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const btn = "inline-flex items-center justify-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
const panel = "rounded-2xl border bg-card p-5 shadow-sm";
const muted = "text-sm text-muted-foreground";
const tag = "inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800";
const label = v => v.alias + " / v" + v.revision;
const scopeOf = v => v?.approval_scope || v?.provider;
const clean = s => s.replaceAll("_"," ");
const write = (path, body, method="POST") => request(base+path, {
  method, headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
});

function Editor({ data, initial, save, cancel, busy }) {
  const [provider, choose] = useState(initial?.provider || "nvidia");
  const preset = data.presets[provider];
  const original = initial?.provider === provider;
  const [url, setUrl] = useState(initial?.base_url || preset.url);
  const keep = original && initial.has_key && initial.base_url === url.trim().replace(/\/+$/, "");
  const aliases = new Set(data.versions.map(v => v.alias));
  let i = 1;
  while (aliases.has("AI_CHANNEL_"+i)) i++;
  return <form className={panel + " space-y-4"} onSubmit={e => {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    save({...values, revision:initial?.revision || 0, timeout_seconds:Number(values.timeout_seconds)});
  }}>
    <h2 className="font-semibold">{initial ? "New revision of "+initial.alias : "Add AI connection"}</h2>
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      <label>Connection alias<input className={field} name="alias" required readOnly={!!initial} pattern="[A-Z][A-Z0-9_]{0,49}" defaultValue={initial?.alias || "AI_CHANNEL_"+i}/></label>
      <label>Provider<select name="provider" className={field} value={provider} onChange={e=>{choose(e.target.value);setUrl(data.presets[e.target.value].url);}}>
        {Object.entries(data.presets).map(([key,p])=><option key={key} value={key}>{p.label}</option>)}
      </select></label>
      <label className="sm:col-span-2">Model ID<input className={field} name="model" key={provider} required defaultValue={original ? initial.model : preset.model} placeholder="Enter a compatible chat model ID"/></label>
      <label>Base URL<input className={field} type="url" name="base_url" value={url} required maxLength={300}
        onChange={e=>setUrl(e.target.value)} placeholder="https://provider.example/v1"/></label>
      <label>Timeout in seconds<input name="timeout_seconds" type="number" className={field} min="2" max="30" required defaultValue={initial?.timeout_seconds || 10}/></label>
      <label className="sm:col-span-2">API key<input key={provider+url} className={field} type="password" name="api_key"
        autoComplete="new-password" spellCheck={false} maxLength={4096} required={!keep}
        placeholder={keep ? "Leave blank to keep the current key" : "Enter provider API key"}/></label>
    </div>
    <p className={muted}>Keys are encrypted on the server. Saving creates an inactive revision.
      {provider==="compatible" ? " Use a public HTTPS endpoint supporting /chat/completions. Changing the URL requires a new key and workspace approval." : " Choose Custom for a different base URL."}</p>
    <div className="flex gap-2"><button className={primary} disabled={busy || data.encryption_ready===false}>Save connection</button><button className={btn} type="button" onClick={cancel}>Cancel</button></div>
  </form>;
}

function Workspace({ row, approval, provider, run, busy }) {
  const [limit,setLimit]=useState(approval?.daily_limit || 100);
  const enabled=!!approval?.enabled;
  const submit = on => {
    if(on && !enabled && !window.confirm("Allow AI-enabled triggers and menus in "+row.name+" to send unmatched messages and candidate descriptions to "+provider+"?")) return;
    run(()=>write("/workspaces/"+row.id,{provider,enabled:on,daily_limit:Number(limit),revision:approval?.revision || 0},"PUT"));
  };
  return <div className="flex flex-wrap items-center gap-3 border-t py-3">
    <div className="min-w-0 flex-1"><strong className="text-sm">{row.name}</strong>
      <p className="text-xs text-muted-foreground">{row.used} requests / {row.tokens} reported tokens today</p></div>
    <label className="text-xs">Daily limit <input className="ml-1 w-24 rounded-lg border bg-background p-2" type="number" min="1" max="100000" value={limit} onChange={e=>setLimit(e.target.value)}/></label>
    {enabled && Number(limit)!==approval.daily_limit && <button className={btn} disabled={busy} onClick={()=>submit(true)}>Save limit</button>}
    <button className={btn} disabled={busy} onClick={()=>submit(!enabled)}>{enabled ? "Revoke access" : "Allow access"}</button>
  </div>;
}

export default function AIManagement() {
  const [data,setData]=useState(null), [editing,edit]=useState(null), [busy,setBusy]=useState(false);
  const [error,setError]=useState(""), [notice,setNotice]=useState(""), [selected,select]=useState("");
  const [scope,setScope]=useState(""),[sample,setSample]=useState("Can someone pick up my laundry tomorrow?");
  const { workspaceId, setIntentAvailability } = useYimy();
  async function refresh() {
    const settings = await request(base);
    setData(settings);
    const current = settings.versions.find(v=>v.id===settings.binding.version_id);
    setIntentAvailability(Boolean(current?.ready && settings.approvals.some(a=>
      a.workspace_id===workspaceId && a.provider===scopeOf(current) && a.enabled)));
  }
  useEffect(()=>{refresh().catch(e=>setError(e.message));},[]);
  async function run(task = null) {
    setBusy(true);setError("");setNotice("");
    try {const message=await task?.();if(typeof message==="string")setNotice(message);await refresh();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  if(!data)return <p role="status">{error || "Loading AI settings..."}</p>;
  const {versions,binding,presets,approvals}=data;
  const active=versions.find(v=>v.id===binding.version_id);
  const version=versions.find(v=>v.id===selected) || active || versions[0];
  const provider=scopeOf(version) || "nvidia";
  const groups=versions.filter((v,i)=>versions.findIndex(x=>x.alias===v.alias)===i);
  function activate(v) {
    const targets=data.workspaces.filter(w=>approvals.some(a=>a.workspace_id===w.id && a.provider===scopeOf(v) && a.enabled));
    const confirmText=v ? "Use "+label(v)+" ("+v.base_url+") for intent recognition? Approved workspaces: "+(targets.map(w=>w.name).join(", ")||"none") : "Turn off AI routing for all workspaces? Keyword rules will still run.";
    if(window.confirm(confirmText))run(async()=>{await write("/binding",{version_id:v?.id || null,revision:binding.revision});select(v?.id||"");setScope("");return "Intent recognition settings saved.";});
  }
  function row(v,latest) {
    return <div className="flex flex-wrap items-center gap-3 border-t py-4" key={v.id}>
      <Cpu className="text-primary" size={20}/>
      <div className="min-w-0 flex-1 space-y-1"><div className="flex flex-wrap items-center gap-2"><strong>{label(v)}</strong>
        {active?.id===v.id && <span className={tag}>Selected</span>}</div>
        <p className="break-all text-sm">{presets[v.provider].label} / {v.model}</p>
        <p className="break-all text-xs text-muted-foreground">{v.base_url} / {v.stored_key ? "Encrypted key ********" : "Server variable"}</p>
        <p className={"text-xs "+(v.ready?"text-emerald-700":"text-amber-800")}>{!v.has_key ? (v.stored_key ? "Cannot decrypt key. Check the server master key." : "Missing "+v.credential) : v.ready ? "Test passed" : v.test_status==="passed" ? "Retest after key change" : clean(v.test_status||"Not tested")}
          {v.tested_at && " / "+new Date(v.tested_at).toLocaleString()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {latest && <button className={btn} onClick={()=>edit(v)}>Edit</button>}
        <button className={btn} disabled={busy || !v.has_key} onClick={()=>run(async()=>{
          const r=await write("/versions/"+v.id+"/test",{});select(v.id);setScope("");
          return label(v)+" / "+clean(r.status)+" / "+r.elapsed_ms+" ms";
        })}>Test connection</button>
        {active?.id!==v.id && <button className={primary} disabled={busy||!v.ready} onClick={()=>activate(v)}>{latest?"Use for intent":"Restore version"}</button>}
      </div>
    </div>;
  }
  return <main className="mx-auto max-w-5xl space-y-5 pb-12">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">AI Management</h1><p className={muted}>Platform settings for WhatsApp and Instagram</p></div>
      <div className="flex gap-2"><button aria-label="Refresh AI settings" className={btn} disabled={busy} onClick={()=>run()}><RefreshCw size={16}/></button>
        <button className={primary} onClick={()=>edit({})}><Plus size={16}/>Add AI connection</button></div>
    </header>
    {(error || busy || notice) && <p role="status" className={"sticky top-1 z-10 rounded-lg border bg-card p-3 text-sm shadow-sm "+(error?"text-red-700":"text-primary")}>{error || (busy?"Working...":notice)}</p>}
    <section className={panel+" flex flex-wrap items-center justify-between gap-3"}>
      <div><h2 className="font-semibold">Intent recognition <span className={tag}>{active ? label(active) : "Off"}</span></h2>
        <p className={muted}>{active ? active.ready ? active.model : "Unavailable. Retest the selected connection." : "Local rules and fallback replies still work."}</p>
        {active && !data.worker && <p className="text-sm text-amber-800">Intent worker offline. Start python -m worker.intent.</p>}
      </div>
      {active && <button className={btn} disabled={busy} onClick={()=>activate(null)}>Turn off</button>}
    </section>
    {data.encryption_ready===false && <p role="alert" className="text-red-700">Set AI_MASTER_ENCRYPTION_KEY on the server and restart the API before saving a key.</p>}
    {editing && <Editor key={editing.id||"new"} initial={editing.id?editing:null} data={data} busy={busy} cancel={()=>edit(null)}
      save={values=>run(async()=>{const result=await write("/connections",values);select(result.id);setScope("");edit(null);return "Saved inactive. Test the connection before switching.";})}/>}
    <section className={panel}><h2 className="mb-3 font-semibold">AI connections</h2>
      {!groups.length && <p className={muted}>Add your first connection using the NVIDIA Nemotron preset.</p>}
      {groups.map(v=><div key={v.id}>{row(v,true)}{v.revision>1 && <details className="pb-3"><summary className="cursor-pointer text-sm text-primary">Earlier versions</summary>
        {versions.filter(x=>x.alias===v.alias && x.id!==v.id).map(x=>row(x,false))}</details>}</div>)}
    </section>
    {version && <>
      <label className="block text-sm font-medium">Connection for testing and workspace access
        <select className={field} value={version.id} onChange={e=>{select(e.target.value);setScope("");setNotice("");}}>
          {versions.map(v=><option key={v.id} value={v.id}>{label(v)} / {v.provider}</option>)}
        </select>
      </label>
      <section className={panel}><h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={18}/>Workspace access / {presets[provider]?.label || provider}</h2>
        <p className={muted+" mb-4"}>Approval covers AI-enabled triggers and menus. Both share the workspace limit, which resets at midnight UTC.</p>
        {data.workspaces.map(w=>{const a=approvals.find(x=>x.workspace_id===w.id&&x.provider===provider);
          return <Workspace key={w.id+provider+a?.revision} row={w} approval={a} provider={provider} busy={busy} run={run}/>;})}
      </section>
      <section className={panel+" space-y-3"}><h2 className="flex items-center gap-2 font-semibold"><FlaskConical size={18}/>Test intent recognition</h2>
        <p className={muted}>Use synthetic text only. This sends a test to {label(version)} without starting a conversation or sending a customer reply.</p>
        <select className={field} aria-label="Test intent set" value={scope} onChange={e=>setScope(e.target.value)}>
          <option value="">Samples / Pickup, pricing and tracking</option>
          {data.channels.filter(c=>approvals.some(a=>a.workspace_id===c.workspace_id&&a.enabled&&a.provider===provider)).map(c=>
            <option key={c.id} value={c.id}>{data.workspaces.find(w=>w.id===c.workspace_id)?.name} / {c.name} / {c.channel}</option>)}
        </select>
        <textarea aria-label="Sample enquiry" maxLength={1000} className={field} value={sample} onChange={e=>setSample(e.target.value)}/>
        <button className={primary} disabled={busy||!version.ready||!sample.trim()} onClick={()=>run(async()=>{
          const r=await write("/versions/"+version.id+"/simulate",{message:sample,connection_id:scope||null});
          return [r.name,clean(r.status),r.elapsed_ms+" ms",r.tokens!=null?r.tokens+" tokens":""].filter(Boolean).join(" / ");
        })}>Test intent</button>
      </section>
    </>}
    <details className={panel}><summary className="cursor-pointer font-medium"><History className="mr-2 inline" size={16}/>Recent changes</summary>
      {data.history.map((h,i)=><p key={i} className="mt-3 break-words border-t pt-2 text-sm">{new Date(h.occurred_at).toLocaleString()} / {h.operation} / Admin {h.actor_user_id} {data.workspaces.find(w=>w.id===h.target_tenant_id)?.name}</p>)}
    </details>
  </main>;
}
