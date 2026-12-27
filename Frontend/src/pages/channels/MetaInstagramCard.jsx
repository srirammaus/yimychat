import { useEffect, useRef, useState } from "react";
import { Instagram, ExternalLink } from "lucide-react";
import { useYimy } from "../../lib/yimy/store";
import { request } from "../../lib/yimy/apiClient";
import { ChannelInboxLink } from "./ChannelInbox";

const post = body => ({method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});
const button = "inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const errors = {
  cancelled: "Login cancelled or expired. Start again when ready.",
  failed: "Meta could not complete login. Check the app configuration and permissions.",
  no_accounts: "No professional Instagram account was shared. Select one during login.",
};

export default function MetaInstagramCard() {
  const {application} = useYimy();
  const card = useRef(null);
  const base = "/apps/" + application.id + "/instagram-meta";
  const [ticket,setTicket] = useState(() => new URLSearchParams(location.hash.slice(1)).get("instagram-meta"));
  const [info,setInfo] = useState(null);
  const [accounts,setAccounts] = useState([]);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    const signal = controller.signal;
    const updated = location.search === "?instagram-updated";
    if (ticket) history.replaceState(history.state,"",location.pathname + location.search);
    async function load() {
      const data = await request(base,{signal});
      if (signal.aborted) return;
      setInfo(data);
      if (errors[ticket]) setError(errors[ticket]);
      else if (ticket) {
        const shared = await request(base+"/accounts",{...post({ticket}),signal});
        if (!signal.aborted) setAccounts(shared);
      }
    }
    load().catch(e=>{if(!signal.aborted)setError(e.message);}).finally(()=>{
      if (signal.aborted) return;
      if (updated) history.replaceState(history.state,"",location.pathname);
      if (ticket || updated) card.current?.scrollIntoView({block:"center"});
    });
    return ()=>controller.abort();
  },[base,ticket]);

  async function change(path,body={}) {
    setBusy(true);
    setError("");
    try {
      const result=await request(base+path,post(body));
      if (path==="/login") return window.location.assign(result.url);
      if (result.unsubscribed===false) window.alert("Disconnected locally. Remove the subscription in Meta if needed.");
      // Reload workspace connections and alerts, then return to this card.
      window.location.replace("/channels?instagram-updated");
    } catch(e) {
      setAccounts([]);
      setTicket(null);
      setError(e.message);
      setBusy(false);
    }
  }

  const active=info?.status==="WORKING" && info.configured;
  const choosing=accounts.length>0;
  const loadingAccounts=ticket && !choosing && !error;
  const originalShared=!info?.account || accounts.some(a=>a.id===info.account);
  const status = !info || loadingAccounts ? "Checking" : !info.configured ? "Setup required" :
    choosing ? (busy ? "Connecting…" : "Confirm account") :
    active ? "Connected" : info.status==="DISCONNECTED" ? "Disconnected" : "Reconnect required";
  const controls = <>
    {info?.configured && <button className={active ? "inline-flex items-center gap-2 py-3 text-sm text-primary" : button}
      disabled={busy} onClick={()=>change("/login")}>
      <ExternalLink size={15}/>{active ? "Renew Meta access" : info.account ? "Reconnect with Meta" : "Connect with Meta"}
    </button>}
    {info?.id && info.status!=="DISCONNECTED" && <button className="ml-3 rounded-xl border px-4 py-3 text-sm text-red-700"
      disabled={busy} onClick={()=>window.confirm("Disconnect official Instagram and pause its automations?") && change("/"+info.id+"/disconnect")}>
      Disconnect</button>}
  </>;
  return <section ref={card} className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
    <header className="flex flex-wrap items-center gap-3">
      <span className="rounded-xl bg-pink-50 p-3 text-pink-600"><Instagram size={22}/></span>
      <div className="flex-1">
        <h2 className="font-semibold">Instagram {info?.username && "@"+info.username}</h2>
        <p className="text-sm text-muted-foreground">Official Meta API &middot; Unified Login</p>
      </div>
      <span role="status" className={"rounded-full px-3 py-1 text-sm "+(choosing ? "bg-amber-50 text-amber-800" : active ? "bg-emerald-50 text-emerald-800" : "bg-secondary")}>
        {status}
      </span>
    </header>
    {info?.id && <ChannelInboxLink cid={info.id} name="Official Instagram"/>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {info && !info.configured && <p className="text-sm">Ask your administrator to complete Meta setup in Channel Management.</p>}
    {info?.configured && !choosing && !loadingAccounts && <p className="text-sm text-muted-foreground">
      {active ? "New text messages arrive by webhook. Automated replies are limited to 24 hours after the customer's last message." :
        "Sign in with Meta and share a business or creator account. Choose the original account when reconnecting."}
    </p>}
    {loadingAccounts ? <p className="text-sm">Checking accounts shared by Meta…</p> : choosing ? <div className="space-y-2">
      <h3 className="text-sm font-medium">Meta sign-in successful. Confirm the Instagram account for {application.name}.</h3>
      <p className="text-sm text-muted-foreground">{originalShared
        ? "Select an account below within 5 minutes of signing in to finish connecting."
        : "The original account was not shared. Cancel and sign in again with @" + info.username + "."}</p>
      {accounts.map(a=><button className={button+" mr-2"} key={a.id} disabled={busy || (!!info?.account && info.account!==a.id)}
        onClick={()=>change("/connect",{ticket,account:a.id})}>Finish connecting @{a.username}</button>)}
      <button className="px-3 text-sm" disabled={busy} onClick={()=>{setAccounts([]);setTicket(null);}}>Cancel</button>
    </div> : active ? <details>
      <summary className="cursor-pointer text-sm font-medium">Manage connection</summary>
      <div className="mt-2">{controls}</div>
    </details> : controls}
  </section>;
}
