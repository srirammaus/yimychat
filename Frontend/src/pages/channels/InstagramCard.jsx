import { ChannelInboxLink } from "./ChannelInbox";
import { useEffect, useState } from "react";
import { Instagram } from "lucide-react";
import { useYimy } from "../../lib/yimy/store";
import { request } from "../../lib/yimy/apiClient";

const field = "mt-1 block w-full rounded-lg border bg-background p-3";

export function InstagramCard() {
  const { application } = useYimy();
  const base = "/apps/" + application.id + "/instagrapi";
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const data = await request(base, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setInfo(data);
        if (data.id) timer = setTimeout(refresh, 30000);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [base]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = JSON.stringify(Object.fromEntries(new FormData(form)));
    form.elements.password.value = "";
    form.elements.code.value = "";
    await change("/connect", body);
  }

  async function change(path, body) {
    if (!body && !window.confirm("Disconnect Instagram and pause this account’s automations?")) return;
    setBusy(true);
    setError("");
    try {
      const result = await request(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (result.revoked === false) window.alert("Disconnected locally. Review active sessions in Instagram and log out this device.");
      location.reload();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const active = info?.status === "WORKING";
  return <section className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-pink-50 p-3 text-pink-700"><Instagram /></div>
        <div><h2 className="font-semibold">Instagram {info?.username && "@" + info.username}</h2>
          <p className="text-sm text-muted-foreground">Instagrapi · Unofficial pilot</p></div>
      </div>
      <span className="rounded-full bg-secondary px-3 py-1 text-sm">{!info ? "Unavailable" : !info.enabled ? "Configuration required" : active ? "Connected" : info.status}</span>
    </header>
    {info?.enabled && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      Test accounts only. Instagram may restrict the account or require verification. YimyChat sends your login to Instagram and stores an encrypted session.
    </p>}
    {info?.id && <ChannelInboxLink cid={info.id} name="Instagram" />}
    {active && <p className="text-sm">Last inbox check · {info.last_sync ? new Date(info.last_sync).toLocaleString() : "Waiting for Instagram worker"}</p>}
    {info?.enabled && !active && <form className="space-y-4" onSubmit={submit}>
      {info.status === "VERIFY" && <p>Check Instagram for verification requests, then reconnect the same account.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        <label>Instagram username<input className={field} name="username" defaultValue={info.username || ""} autoComplete="username" required /></label>
        <label>Password<input className={field} type="password" name="password" autoComplete="current-password" required /></label>
        <label>2FA code (if enabled)<input className={field} name="code" autoComplete="one-time-code" /></label>
      </div>
      <button disabled={busy} className="rounded-lg bg-primary px-5 py-3 text-primary-foreground disabled:opacity-50">{busy ? "Please wait…" : "Connect Instagram"}</button>
    </form>}
    {info?.id && info.status !== "DISCONNECTED" && <button disabled={busy} className="rounded-lg border border-red-200 px-4 py-2 text-red-700" onClick={() => change("/" + info.id + "/disconnect")}>Disconnect Instagram</button>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </section>;
}
