import { useEffect, useState } from "react";
import { Rocket } from "lucide-react";
import { demo, request } from "@/lib/yimy/apiClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useYimy } from "@/lib/yimy/store";

export default function PublishDialog({ open, onOpenChange, automation, nodes, blockers, saved, onJumpToNode }) {
  const { application, publishAutomation } = useYimy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(demo);
  const { id, draft_revision: revision } = automation;
  const eligible = saved && !blockers.length;

  useEffect(() => {
    if (demo || !eligible) return;
    const controller = new AbortController();
    setChecked(false);
    setError("");
    request("/apps/" + application.id + "/flows/" + id + "/review", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision }), signal: controller.signal,
    }).then(() => {
      if (!controller.signal.aborted) setChecked(true);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [application?.id, id, revision, eligible]);

  async function publish() {
    setBusy(true);
    try {
      await publishAutomation(id);
      onOpenChange(false);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Rocket className="h-5 w-5" />Review and publish</DialogTitle>
        <DialogDescription>{demo ? "Save a local demo version." : automation.published_version_id
          ? "You are reviewing the draft. The published version stays active until you publish a replacement."
          : "Publish this draft. Automatic replies require the worker."}</DialogDescription>
      </DialogHeader>
      {blockers.length ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
        <p className="text-sm font-semibold">Fix before publishing</p>
        {blockers.map((item, index) => <button key={index} className="mt-2 block text-left text-sm underline"
          onClick={() => { if (item.nodeId) onJumpToNode(item.nodeId); onOpenChange(false); }}>
          {item.title}
        </button>)}
      </div> : error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>
        : !saved ? <p>Save the draft before reviewing.</p>
        : !checked ? <p role="status">Checking the saved draft...</p>
        : <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">No publish blockers found.</p>}
      <div className="rounded-lg border p-3 text-sm"><strong>{automation.name}</strong>
        <p className="mt-1 text-xs text-muted-foreground">{nodes.length} steps</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button onClick={publish} disabled={busy || !eligible || !checked || !!error}>
          {busy ? "Publishing..." : "Publish version"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
