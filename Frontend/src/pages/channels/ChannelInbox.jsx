import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Inbox, RefreshCw } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useYimy } from "../../lib/yimy/store";
import { request } from "../../lib/yimy/apiClient";

const date = value => new Date(value).toLocaleString([], {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});
const link = "rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-secondary disabled:opacity-40";

export function ChannelInboxLink({ cid, name }) {
  return <Link to={"/channels/" + cid + "/inbox"}
    className="flex w-full items-center gap-3 rounded-xl border bg-secondary/40 px-4 py-3 text-sm font-semibold hover:bg-secondary">
    <Inbox size={18} className="text-primary" />{name} inbox
    <ChevronRight size={17} className="ml-auto" />
  </Link>;
}

export function ChannelInboxPage() {
  const { cid } = useParams();
  const { application, connections } = useYimy();
  const selected = connections.find(item => item.id === cid);
  const channel = selected?.channel;
  const name = channel === "whatsapp" ? "WhatsApp" : channel === "instagram" ? (selected.provider === "meta" ? "Instagram (official)" : "Instagram (Instagrapi)") : null;
  const base = "/apps/" + application.id + "/connections/" + cid + "/inbox";
  return <div className="mx-auto max-w-5xl space-y-5">
    <Link to="/channels" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
      <ArrowLeft size={16} />Channels &amp; Connections
    </Link>
    <h1 className="text-2xl font-semibold">{name ? name + " inbox" : "Inbox unavailable"}</h1>
    {name ? <Threads key={base} base={base} name={name} /> :
      <p className="text-sm text-muted-foreground">This connection is unavailable in the current workspace.</p>}
  </div>;
}

function Threads({ base, name }) {
  const [page, setPage] = useState(0);
  const [chat, setChat] = useState(null);
  const [cursors, setCursors] = useState([]);
  const before = cursors.at(-1);
  const path = chat ? base + "?conversation=" + chat.id + (before == null ? "" : "&before=" + before)
    : base + "?offset=" + page * 25;
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["inbox", path], queryFn: ({ signal }) => request(path, { signal }),
    refetchInterval: before == null && (chat || !page) ? 30000 : false,
    refetchIntervalInBackground: false, gcTime: 0, retry: false,
  });
  return <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
    <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
      {chat ? <button className={link + " flex min-w-0 items-center gap-2"} onClick={() => {
        setChat(null); setCursors([]);
      }}><ArrowLeft size={16} className="shrink-0" /><span className="truncate">{chat.contact}</span></button>
        : <span className="px-1 text-sm font-medium">Conversations</span>}
      <button className={link + " flex items-center gap-2"} disabled={isFetching} onClick={() => refetch()}>
        <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />Refresh
      </button>
    </div>
    {!error && chat && data?.activity?.length > 0 && <details className="border-b p-3 text-xs">
      <summary className="cursor-pointer font-medium">Business activity ({data.activity.length})</summary>
      {data.activity.map((a,i) => <div key={i} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2">
        <span>{a.name} / {a.status} {a.error_code} {a.wait_node && !a.outcome && " / waiting at " + a.wait_node}</span>
        <span>{date(a.created_at)} / {a.attempts} attempts {a.finished_at && "/ " + Math.ceil((new Date(a.finished_at)-new Date(a.created_at))/1000) + "s"}</span>
      </div>)}
    </details>}
    {error ? <p role="alert" className="p-4 text-sm text-red-700">{error.message}</p> :
      !data ? <p className="p-4 text-sm">Loading inbox...</p> :
      !data.items.length ? <div className="space-y-2 px-6 py-20 text-center text-sm">
        <Inbox className="mx-auto mb-4 text-primary" size={32} />
        <p className="font-medium">No messages here yet</p>
        <p className="text-muted-foreground">New {name} texts and automated replies will appear here.</p>
      </div> : chat ? <div key={path} className={"flex max-h-[65vh] overflow-y-auto bg-secondary/30 " +
        (before == null ? "flex-col-reverse" : "flex-col")}>
        <div className="flex flex-col gap-3 p-4">
          {data.more && <button className={link} onClick={() => setCursors([...cursors, data.items[0].sequence])}>Older messages</button>}
          {data.items.map(m => <div key={m.id} className={"max-w-[85%] rounded-2xl px-4 py-2 text-sm " +
            (m.direction === "outbound" ? "self-end rounded-br-sm bg-primary text-primary-foreground"
              : "self-start rounded-bl-sm border bg-card")}>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>
            <p className="mt-1 text-xs opacity-80">{date(m.created_at)} &middot; {m.delivery_state}{m.during_action && " / Received while waiting for an action"}</p>
          </div>)}
          {cursors.length > 0 && <button className={link} onClick={() => setCursors(cursors.slice(0, -1))}>Newer messages</button>}
        </div>
      </div> : <div className="max-h-[65vh] divide-y overflow-y-auto">
        {data.items.map(t => <button key={t.id} className="block w-full px-4 py-3 text-left hover:bg-secondary"
          onClick={() => setChat(t)}>
          <span className="flex items-center justify-between gap-3 text-sm">
            <strong className="truncate">{t.contact}</strong>
            <span className="shrink-0 text-xs text-muted-foreground">{date(t.created_at)}</span>
          </span>
          <span className="mt-1 block truncate text-sm text-muted-foreground">{t.direction === "outbound" && "You: "}{t.preview}</span>
        </button>)}
      </div>}
    {!chat && (page > 0 || data?.more) && <div className="flex justify-between border-t p-2">
      <button className={link} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <button className={link} disabled={!data?.more} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </div>;
}
