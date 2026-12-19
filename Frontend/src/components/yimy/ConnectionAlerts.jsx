import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { useYimy } from "@/lib/yimy/store";
import { request } from "@/lib/yimy/apiClient";

export default function ConnectionAlerts() {
  const { user } = useAuth();
  const { application, connections } = useYimy();
  const [events, setEvents] = useState([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const path = user.is_platform_admin ? "/platform/sessions/events" : "/apps/" + application.id + "/events";
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const rows = await request(path, { signal: controller.signal });
        setEvents(rows);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [path]);
  const paused = connections.find(c => {
    const latest = events.find(e => e.connection_id === c.id && e.status !== "REPLY_EXPIRED");
    return latest ? latest.status !== "WORKING" : !c.connected;
  });
  const outage = user.is_platform_admin && events.some((e, i) =>
    ["FAILED", "UNAVAILABLE"].includes(e.status) && events.findIndex(x => x.connection_id === e.connection_id) === i);
  return <div className="relative flex items-center justify-end gap-3 border-b bg-card px-4 py-2 text-sm">
    {failed && <span>Alerts unavailable</span>}
    {outage && <Link className="text-red-700" to="/channels">Check tenant session failures</Link>}
    {paused && <Link className="mr-auto text-amber-800 underline" to="/channels">Automations paused · Check WhatsApp connection</Link>}
    <button className="flex items-center gap-2" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Bell size={16}/> Connection history
    </button>
    {open && <div className="absolute right-2 top-full z-50 max-h-80 w-80 overflow-auto rounded-lg border bg-card p-4 shadow-lg">
      {!events.length && "No connection events yet."}
      {events.map(e => <div key={e.id} className="border-b py-2">
        <strong>{e.name || application.name}</strong> · {e.status}
        <p className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()}</p>
      </div>)}
    </div>}
  </div>;
}
