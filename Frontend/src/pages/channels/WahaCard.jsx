import { ChannelInboxLink } from "./ChannelInbox";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Unplug } from "lucide-react";
import { useYimy } from "../../lib/yimy/store";
import { request } from "../../lib/yimy/apiClient";

const button = "rounded-lg bg-primary px-5 py-3 font-medium text-primary-foreground disabled:opacity-50";
const field = "mt-1 block w-full rounded-lg border bg-background p-3";
const post = data => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

export function WahaCard({ connection }) {
  const { application, updateConnection } = useYimy();
  const base = "/apps/" + application.id + "/waha/";
  const [id, setId] = useState(connection?.id);
  const [info, setInfo] = useState({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const recovered = useRef(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (info.status !== "STARTING") return;
    const timeout = setTimeout(() => setSlow(true), 30000);
    return () => clearTimeout(timeout);
  }, [info.status]);
  useEffect(() => {
    if (!id || busy) return;
    const controller = new AbortController();
    let timer;
    let retry = 5000;
    async function refresh() {
      if (document.hidden) {
        timer = setTimeout(refresh, 10000);
        return;
      }
      try {
        const result = await request(base + id + "?cached=true", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (result.status === "WORKING") recovered.current = false;
        if (["FAILED", "STOPPED"].includes(result.status) && !recovered.current) {
          setInfo({ ...result, status: "STARTING" });
          const recovery = await request(base + id + "/recover", { ...post({}), signal: controller.signal });
          if (controller.signal.aborted) return;
          recovered.current = true;
          result.status = recovery.status;
        }
        retry = 5000;
        setInfo(result);
        setMessage(previous => previous === "Connection unavailable. Retrying automatically…" ||
          previous === "WAHA unavailable. Check the service and retry." ? "" : previous);
        updateConnection({ id, channel: "whatsapp", provider: "waha", status: result.status, capabilities_json: result.capabilities, steps: result.steps, connected: result.connected, content: result.content, choices: result.choices });
        if (!controller.signal.aborted) timer = setTimeout(refresh, result.status === "STARTING" ? 4000 : result.qr ? 10000 : 60000);
      } catch (error) {
        if (!controller.signal.aborted) {
          setInfo({ status: "UNAVAILABLE" });
          if (error.status >= 500 || !error.status) {
            setMessage("Connection unavailable. Retrying automatically…");
            timer = setTimeout(refresh, retry);
            retry = Math.min(retry * 2, 120000);
          } else {
            setMessage(error.message);
          }
        }
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [base, id, attempt, busy]);

  async function disconnect() {
    if (!window.confirm("Disconnect WhatsApp " + (info.original || "") +
      "? Automations will pause. Your workflows and conversations will be kept. Scan a QR code to reconnect.")) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await request(base + id + "/disconnect", post({}));
      setInfo({ ...result, original: info.original });
      updateConnection({ id, channel: "whatsapp", provider: "waha", connected: false, status: result.status });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(action) {
    if (action === "replace" && !window.confirm("Archive the old connection and start a new one? Old conversations and queued replies will stay archived.")) return;
    setBusy(true);
    try {
      await request(base + id + "/identity", post({ action, account: info.detected }));
      location.reload();
    } catch (error) {
      setMessage(error.message);
      setBusy(false);
    }
  }

  async function action(phone) {
    setBusy(true);
    setMessage("");
    try {
      if (phone) {
        await request(base + id + "/test", post({phone}));
        setMessage("WAHA accepted the test message.");
      } else {
        const result = await request(base + "pair", post({}));
        setId(result.id);
        setAttempt(value => value + 1);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  const working = info.status === "WORKING";
  const offline = ["DISCONNECTED", "RELEASED"].includes(info.status);
  return <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><MessageCircle size={24} /></div>
        <div><h2 className="font-semibold">WhatsApp</h2>
          <p className="text-sm text-muted-foreground">WAHA {info.original || ""}</p>
        </div>
      </div>
      <span role="status" className={"rounded-full px-3 py-1 text-sm " + (working ? "bg-emerald-50 text-emerald-800" : "bg-secondary")}>
        {working ? "Connected" : offline ? "Disconnected" : info.status?.replaceAll("_", " ") || (id ? "Checking connection" : "Not connected")}
      </span>
    </header>
    {id && <ChannelInboxLink cid={id} name="WhatsApp" />}
    {info.status === "STARTING" && <p>Preparing your QR code...</p>}
    {info.qr && <><p>In WhatsApp, open Linked devices, choose Link a device and scan this code.</p>
      <img className="mx-auto w-72" src={info.qr} alt="WhatsApp pairing QR code" /></>}
    {["VERIFY", "MISMATCH"].includes(info.status) ? <div className="space-y-3 rounded-lg bg-amber-50 p-4">
      <strong>Automations paused - verify your WhatsApp number</strong>
      <p>{info.original ? "Previous number: " + info.original : "This connection predates number verification."}</p>
      <p>Connected number: +{info.detected}</p>
      <p>Only confirm the original number if it owns the existing conversations. A new number requires copying and publishing your selected flows.</p>
      {info.status === "VERIFY" && <button className={button} disabled={busy} onClick={() => decide("confirm")}>Confirm original number</button>}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} onClick={() => decide("reconnect")}>Disconnect and pair original number</button>
        <button className={button} disabled={busy} onClick={() => decide("replace")}>Use new number</button>
      </div>
    </div> : info.status === "WORKING" ?
      <form className="space-y-4 border-t pt-4" onSubmit={event => {
        event.preventDefault();
        const phone = event.currentTarget.elements.phone.value.trim().replace(/^\+/, "").replace(/[\s()-]/g, "");
        if (!/^[1-9][0-9]{6,14}$/.test(phone)) {
          setMessage("Enter 7–15 digits including the country code, for example +91 98765 43210.");
          return;
        }
        action(phone);
      }}>
        <label>Test phone number including country code<input className={field} name="phone" type="tel" autoComplete="tel" required placeholder="+91 98765 43210" onChange={() => setMessage("")} /></label>
        <button className={button} disabled={busy}>Send test message</button>
      </form> :
      info.qr || (info.status === "STARTING" && !slow) || (id && !info.status) ? null :
      info.status === "UNAVAILABLE" ? <button className={button} disabled={busy} onClick={() => action()}>Retry connection</button> :
      <button className={button} disabled={busy} onClick={() => action()}>{offline ? "Reconnect WhatsApp" : id ? "Retry pairing" : "Connect WhatsApp"}</button>}
    {working && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <p className="text-sm text-muted-foreground">Disconnecting pauses automations on this number.</p>
      <button className="flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
        disabled={busy} onClick={disconnect}><Unplug size={16} />Disconnect</button>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}


