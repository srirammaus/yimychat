import { demo } from "@/lib/yimy/apiClient";
import { useState } from 'react';
import { Rocket } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useYimy } from '@/lib/yimy/store';

export default function PublishDialog({ open, onOpenChange, automation, nodes, onJumpToNode }) {
  const { application, connections, actions, knowledge, teams, publishAutomation } = useYimy(); const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const connection = connections.find((item) => item.id === (automation.connection_id || application?.connectionId));
  const blockers = [];
  if (!nodes.some((node) => node.type === 'trigger')) blockers.push({ title: 'Add a trigger step.' });
  nodes.forEach((node) => {
    if (!demo && node.type !== "trigger" && !connection?.steps?.includes(node.type)) {
      blockers.push({nodeId: node.id, title: node.title + " is unavailable on this connection."});
    }
    if (node.type === 'trigger' && (!connection || connection.status !== 'connected')) blockers.push({ nodeId: node.id, title: 'Connect a channel for the trigger.' });
    if (node.type === 'action' && !actions.some((action) => action.key === node.config?.actionKey && action.status === 'configured')) blockers.push({ nodeId: node.id, title: `${node.title}: choose a configured business action.` });
    if (node.type === 'ai' && !knowledge.some((item) => item.id === node.config?.knowledgeId && item.sources?.some((source) => source.status === 'ready'))) blockers.push({ nodeId: node.id, title: `${node.title}: choose ready knowledge.` });
    if (node.type === 'handoff' && !teams.some((item) => item.id === node.config?.teamId && item.inboxEnabled)) blockers.push({ nodeId: node.id, title: `${node.title}: enable a team inbox.` });
  });
  async function publish() { setBusy(true); try { await publishAutomation(automation.id); onOpenChange(false); } catch (reason) { setError(reason.message); } finally { setBusy(false); } }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle className="flex items-center gap-2"><Rocket className="h-5 w-5"/>Review and publish</DialogTitle><DialogDescription>{demo ? "Save a local demo version." : "Save a published version. Automatic replies require the worker."}</DialogDescription></DialogHeader><div className="space-y-3">{blockers.length ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3"><p className="text-sm font-semibold text-amber-900">{blockers.length} item(s) need attention</p><div className="mt-2 space-y-2">{blockers.map((item, index) => <button key={`${item.nodeId}-${index}`} onClick={() => { item.nodeId && onJumpToNode(item.nodeId); onOpenChange(false); }} className="block text-left text-xs text-amber-900 underline">{item.title}</button>)}</div></div> : <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">No publish blockers found.</p>}<div className="rounded-lg border p-3 text-sm"><p><strong>{automation.name}</strong></p><p className="mt-1 text-xs text-muted-foreground">{nodes.length} steps</p></div></div>{error && <p role="alert" className="text-red-700">{error}</p>}<DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={publish} disabled={busy || blockers.length > 0}>{busy ? 'Publishing…' : 'Publish version'}</Button></DialogFooter></DialogContent></Dialog>;
}


