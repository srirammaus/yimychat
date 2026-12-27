import { useEffect, useState } from "react";
import { request } from "../../lib/yimy/apiClient";

const names = {
  "whatsapp.waha": "WhatsApp · WAHA",
  "instagram.instagrapi": "Instagram · Instagrapi",
  "whatsapp.meta": "WhatsApp · Meta",
  "instagram.meta": "Instagram · Meta",
  "messenger.meta": "Messenger · Meta",
};
const url = "/platform/channels";
const label = enabled => enabled ? "Enabled" : "Disabled";

export default function ChannelManagement() {
  const [data, setData] = useState(null);
  const [workspace, selectWorkspace] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    request(url).then(setData).catch(error => setNotice(error.message));
  }, []);

  async function save(key, value) {
    const enabled = value === "default" ? null : value === "on";
    if (!workspace && !window.confirm("Change the default for " + names[key] + " to " + label(enabled) +
      "? This affects all workspaces without an override.")) return;
    setBusy(true);
    setNotice("");
    try {
      await request(url + "/" + key, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace_id: workspace || null, enabled }) });
      setData(await request(url));
      setNotice(names[key] + " saved.");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-5xl space-y-5">
    <header>
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">KT administration</p>
      <h1 className="my-2 text-2xl font-semibold">Channel Management</h1>
      <p className="text-sm text-muted-foreground">Workspace overrides take priority over global defaults. Disabling access pauses automation processing and keeps existing sessions and workflows.</p>
    </header>
    <InstagramSetup />
    {data && <>
      <label className="block text-sm font-medium">Manage access for
        <select className="mt-2 block w-full max-w-md rounded-lg border bg-card p-3" value={workspace} disabled={busy}
          onChange={e => { selectWorkspace(e.target.value); setNotice(""); }}>
          <option value="">Global defaults</option>
          {data.tenants.map(t => <option key={t.id} value={t.id}>{t.name} · {t.id.slice(0,8)}</option>)}
        </select>
      </label>
      <div className="divide-y rounded-2xl border bg-card shadow-sm">
        {Object.entries(names).map(([key, title]) => {
          const override = data.overrides.find(o => o.key === key && o.workspace_id === workspace);
          const value = workspace ? override?.enabled : data.defaults[key];
          const effective = value ?? data.defaults[key];
          return <div key={key} className="flex flex-wrap items-center gap-4 p-5">
            <div className="mr-auto">
              <h2 className="font-semibold">{title}</h2>
              <p className="text-sm text-muted-foreground">{workspace ? "Global default · " + label(data.defaults[key]) :
                data.overrides.filter(o => o.key === key).length + " workspace overrides"}
                {key.endsWith(".meta") && key !== "instagram.meta" && " · Planned integration"}
                {key === "instagram.instagrapi" && " · Unofficial pilot"}</p>
            </div>
            <span className={"rounded-full px-3 py-1 text-xs font-medium " + (effective ? "bg-emerald-50 text-emerald-800" : "bg-secondary")}>{label(effective)}</span>
            <select aria-label={title} disabled={busy} className="w-44 rounded-lg border bg-card p-2 text-sm"
              value={value == null ? "default" : value ? "on" : "off"} onChange={e => save(key, e.target.value)}>
              {workspace && <option value="default">Use global default</option>}
              <option value="on">Enable</option>
              <option value="off">Disable</option>
            </select>
          </div>;
        })}
      </div>
      <p className="text-sm text-muted-foreground">Changes save immediately. Planned integrations remain unavailable until their connectors are installed.</p>
    </>}
    <p role="status">{busy ? "Saving…" : notice}</p>
  </section>;
}

function InstagramSetup() {
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    request("/platform/instagram-meta").then(setSetup).catch(()=>setSetup({error:true}));
  }, []);
  if (!setup) return null;
  if (setup.error) return <p role="alert">Unable to load Instagram setup.</p>;
  return <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
    <h2 className="font-semibold">Instagram &middot; Meta Unified Login</h2>
    <p>{setup.configured ? "Server configuration present" : "Server setup required"}</p>
    {setup.missing.length > 0 && <p className="break-words text-muted-foreground">
      Missing settings &middot; {setup.missing.map(k=>"META_IG_"+k).join(", ")}</p>}
    {[["Redirect URL",setup.redirect],["Webhook callback URL",setup.webhook]].map(([label,value])=>
      <label key={label} className="block">{label}
        <input className="mt-1 w-full rounded-lg border bg-background p-2 font-mono text-xs" readOnly
          onFocus={e=>e.target.select()} value={value.startsWith("/") ? "https://YOUR-PUBLIC-HOST"+value : value}/>
      </label>)}
    <p className="text-muted-foreground">Use the server's META_IG_VERIFY_TOKEN in Meta and subscribe to messages. Enable access below for your test workspace.</p>
  </section>;
}
