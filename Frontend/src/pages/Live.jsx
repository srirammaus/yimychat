import MetaInstagramCard from "./channels/MetaInstagramCard";
import { InstagramCard } from "./channels/InstagramCard";
import { WahaCard } from "./channels/WahaCard";
import { useAuth } from "../lib/AuthContext";
import { useEffect, useState } from "react";
import { useYimy } from "../lib/yimy/store";
import { request } from "../lib/yimy/apiClient";

const button = "rounded-lg bg-primary px-5 py-3 font-medium text-primary-foreground disabled:opacity-50";
const field = "mt-1 block w-full rounded-lg border bg-background p-3";
const post = data => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

export function AccountForm() {
  const [register, setRegister] = useState(location.pathname === "/register");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      await request(register ? "/auth/register" : "/auth/login", post(data));
      location.replace("/");
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  }

  return <main className="grid min-h-screen place-items-center bg-secondary p-6">
    <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border bg-card p-8 shadow-sm">
      <p className="font-bold text-primary">YimyChat</p>
      <h1 className="text-2xl font-semibold">{register ? "Create your workspace" : "Sign in"}</h1>
      {register && <label className="block">Business name<input className={field} name="business" required maxLength={120} /></label>}
      <label className="block">Email<input className={field} name="email" type="email" autoComplete="username" required /></label>
      <label className="block">Password<input type="password" className={field} name="password" required minLength={8}
        maxLength={256} autoComplete={register ? "new-password" : "current-password"} /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className={button + " w-full"}>{register ? "Create account" : "Sign in"}</button>
      <button type="button" disabled={busy} className="text-primary" onClick={() => {
        setRegister(!register);
        setError("");
      }}>{register ? "Already registered? Sign in" : "Create an account"}</button>
    </form>
  </main>;
}

const channels = [
  { channel: "whatsapp", provider: "waha", Card: WahaCard },
  { channel: "instagram", provider: "meta", Card: MetaInstagramCard },
  { channel: "instagram", provider: "instagrapi", Card: InstagramCard },
  { channel: "whatsapp", provider: "meta", label: "WhatsApp Cloud API" },
  { channel: "messenger", provider: "meta", label: "Messenger" },
];

export function WhatsApp() {
  const { user } = useAuth();
  const { application, connections } = useYimy();
  const [policy, setPolicy] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => request("/apps/" + application.id + "/channel-access", { signal: controller.signal })
      .then(access => setPolicy({ id: application.id, access }))
      .catch(() => { if (!controller.signal.aborted) setPolicy({ id: application.id, failed: true }); });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [application.id]);
  const access = policy?.id === application.id && policy.access;
  return <div className="mx-auto max-w-5xl space-y-6">
    <header>
      <h1 className="text-2xl font-semibold">Channels &amp; Connections</h1>
      <p className="mt-1 text-sm text-muted-foreground">Manage messaging accounts for {application.name}.</p>
    </header>
    {!access && <p role="status">{policy?.failed ? "Unable to load channel access. Retrying…" : "Loading channels…"}</p>}
    {access && channels.filter(item => item.Card).map(({ channel, provider, Card }) => {
      if (!access[channel + "." + provider]) return <section key={provider} className="rounded-xl border bg-card p-5">
        <h2 className="font-semibold">{provider === "meta" ? "Instagram (official)" : channel === "whatsapp" ? "WhatsApp · WAHA" : "Instagram · Instagrapi"}</h2>
        <p className="text-sm text-muted-foreground">Disabled by your platform administrator</p>
      </section>;
      const matches = connections.filter(c => c.channel === channel && c.provider === provider);
      return (matches.length ? matches : [null]).map(connection =>
        <Card key={[application.id, channel, provider, connection?.id].join("/")} connection={connection} />);
    })}
    <section>
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">Planned channels</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {channels.filter(item => !item.Card).map(item =>
          <div key={item.channel} className="rounded-xl border bg-card p-4">
            <h3 className="font-medium">{item.label}</h3>
            <p className="mt-1 text-sm text-muted-foreground">Meta</p>
          </div>)}
      </div>
    </section>
    {user.is_platform_admin && <SessionManager />}
  </div>;
}

function SessionManager() {
  const [rows, setRows] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function reload() {
    try {
      setRows(await request("/platform/sessions"));
    } catch (error) {
      setMessage(error.message);
    }
  }
  useEffect(() => { reload(); }, []);

  async function manage(row, action) {
    if (action !== "refresh" && !window.confirm(action + " WhatsApp for " + row.name +
      "? " + (action === "restart" ? "Messaging may pause briefly." : "The customer will need to pair again."))) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await request("/platform/sessions/" + row.workspace_id + "/" + row.id + "/" + action, post({}));
      setMessage(row.name + " · " + result.status);
      await reload();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-xl border bg-card p-6">
    <div className="flex items-center justify-between">
      <h2 className="text-lg font-semibold">All WhatsApp sessions</h2>
      <button className="text-sm text-primary" onClick={reload}>Reload list</button>
    </div>
    {message && <p role="status" className="my-3 text-sm">{message}</p>}
    {!rows.length && <p className="mt-4 text-muted-foreground">No sessions allocated.</p>}
    {rows.map(row => <div key={row.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <div><strong>{row.name}</strong> · {row.status}
        <p className="text-xs text-muted-foreground">Tenant {row.workspace_id}</p>
        <p className="text-xs text-muted-foreground">{row.checked_at && new Date(row.checked_at).toLocaleString()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {["refresh", "restart", "disconnect", "release"].map(action =>
          <button key={action} disabled={busy} onClick={() => manage(row, action)}
            className="rounded-md border px-3 py-2 text-sm capitalize hover:bg-secondary disabled:opacity-50">{action}</button>)}
      </div>
    </div>)}
  </section>;
}


