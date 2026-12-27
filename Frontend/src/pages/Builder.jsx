import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Search,
  Rocket,
  Cloud,
  CloudOff,
  Loader2,
  Eye,
  Workflow,
  ListOrdered,
  SlidersHorizontal,
  MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import { useYimy } from "@/lib/yimy/store";
import { createNode } from "@/lib/yimy/nodeCatalog";
import { replyIssue, withReplyBranches } from "@/lib/yimy/replyHandling";
import { recognitionIssue } from "@/lib/yimy/choiceRecognition";
import AutomationCanvas, { placeCopies } from "@/components/yimy/AutomationCanvas";
import Inspector from "@/components/yimy/inspector/Inspector";
import StepsList from "@/components/yimy/StepsList";
import { demo } from "@/lib/yimy/apiClient";
import { DraftPreview } from "./LiveFlows";
import PreviewChat from "@/components/yimy/PreviewChat";
import PublishDialog from "@/components/yimy/PublishDialog";
import { configure, buildGroup, groupFor, resize, outcomes, sources, copyGroup } from "@/lib/yimy/parallel";
import AddStepMenu from "@/components/yimy/AddStepMenu";
import { StatusPill, DemoBadge } from "@/components/yimy/primitives";
import { cn } from "@/lib/utils";

export default function Builder() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { aiIntentAvailable, automations, application, connections, actions, knowledge, teams, saveAutomationDraft, loading } = useYimy();
  const { toast } = useToast();

  const automation = automations.find((a) => a.id === id) || null;
  const [nodes, setNodes] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [saveState, setSaveState] = useState("saved");
  const [rightTab, setRightTab] = useState("edit");
  const [mobileTab, setMobileTab] = useState("steps");
  const [search, setSearch] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const editorPanel = useRef(null);
  const [inspectorWidth, setInspectorWidth] = useState(392);
  const [resizingInspector, setResizingInspector] = useState(false);
  const dirty = useRef(false);
  const openedPublish = useRef(false);

  const connection = connections.find((c) => c.id === (automation?.connection_id || application?.connectionId));

  useEffect(() => {
    if (!resizingInspector) return undefined;
    const previousCursor = document.body.style.cursor;
    const previousSelection = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (event) => setInspectorWidth(Math.max(300, Math.min(680, window.innerWidth - event.clientX)));
    const stop = () => setResizingInspector(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelection;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
  }, [resizingInspector]);

  useEffect(() => {
    if (!automation) return;
    setNodes((automation.nodes || []).map(node => withReplyBranches(node)));
    setSelectedId((automation.nodes || []).find((n) => n.type === "trigger")?.id || automation.nodes?.[0]?.id || null);
    setPast([]);
    setFuture([]);
    setSaveState("saved");
    dirty.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [automation?.id]);

  useEffect(() => {
    if (!dirty.current || !automation) return;
    setSaveState("saving");
    let active = true;
    const save = async () => {
      try {
        await saveAutomationDraft(automation.id, nodes);
        if (!active) return;
        dirty.current = false;
        setSaveState("saved");
      } catch (error) {
        if (active) {
          setSaveState("error");
          toast({ title: "Draft not saved", description: error.message });
        }
      }
    };
    const timer = demo ? setTimeout(save, 850) : null;
    if (!demo) save();
    return () => { active = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes]);

  useEffect(() => {
    if (!automation || openedPublish.current || searchParams.get("intent") !== "publish") return;
    openedPublish.current = true;
    setPublishOpen(true);
  }, [automation, searchParams]);

  const apply = (next) => {
    setPast((p) => [...p.slice(-40), nodes]);
    setFuture([]);
    setNodes(next);
    dirty.current = true;
  };

  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [nodes, ...f]);
    setNodes(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
    dirty.current = true;
  };

  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, nodes]);
    setNodes(future[0]);
    setFuture((f) => f.slice(1));
    dirty.current = true;
  };

  useEffect(() => {
    const onKey = (event) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [past, future, nodes]);

  const selected = nodes.find((n) => n.id === selectedId) || null;

  const review = useMemo(() => {
    const blockers = [];
    const byId = new Map(nodes.map(node => [node.id, node]));
    const reachable = new Set(nodes.filter(node => node.type === "trigger").map(node => node.id));
    for (const id of reachable) {
      const node = byId.get(id);
      for (const edge of [...(node.branches || []), ...(node.config?.options || [])]) {
        if (byId.has(edge.to)) reachable.add(edge.to);
      }
    }
    const disconnected = new Set();
    for (const node of nodes) {
      if (reachable.has(node.id)) continue;
      disconnected.add(node.id);
      blockers.push({ nodeId: node.id, title: `Connect “${node.title}” (${node.id}) to the trigger or remove it.` });
    }
    if (nodes.length === 1 && reachable.size) blockers.push({ title: "Connect a step to the trigger." });
    if (!nodes.some((node) => node.type === "trigger")) blockers.push({ title: "Add a trigger step." });
    nodes.forEach((node) => {
      if (node.type === "choices") {
        const issue = recognitionIssue(node.config, aiIntentAvailable);
        if (issue) blockers.push({ nodeId:node.id, title:node.title + " — " + issue });
      }
      if (["ask","choices"].includes(node.type)) {
        const issue = replyIssue(node);
        if (issue) blockers.push({ nodeId:node.id, title:node.title + " — " + issue });
      }
      if (!demo && node.type === "trigger") {
        const config = node.config || {};
        if (config.enabled === false) blockers.push({ nodeId: node.id, title: "Turn on Trigger enabled under When this runs." });
        if (config.aiIntent && !aiIntentAvailable) blockers.push({nodeId:node.id, title:"Enable workspace AI access or turn off AI intent."});
        if (config.aiIntent && (!config.intentName?.trim() || !config.intentDescription?.trim()
            || !config.intentExamples?.length || config.intentExamples.length > 5
            || config.intentExamples.some(e=>!e.trim() || e.length > 150)
            || !config.keywords?.some(k=>k.trim()) || !node.branches.some(b=>b.key==="match" && b.to))) {
          blockers.push({nodeId:node.id, title:"Add a keyword, match destination, intent name, description and 1 to 5 short examples."});
        }
        if (!config.defaultReply && !config.keywords?.some(word => word.trim())) {
          blockers.push({ nodeId: node.id, title: "Add a trigger phrase or enable the default reply." });
        }
      }
      if (!demo && node.type !== "trigger" && !connection?.steps?.includes(node.type)) {
        blockers.push({ nodeId: node.id, title: node.title + " is unavailable on this connection." });
      }
      if (node.type === "trigger" && (!connection || connection.status !== "connected")) blockers.push({ nodeId: node.id, title: "Connect a channel for the trigger." });
      if (node.type === "action" && !actions.some((action) => action.key === node.config?.actionKey && action.status === "configured")) blockers.push({ nodeId: node.id, title: `${node.title}: choose a configured business action.` });
      if (node.type === "ai" && !knowledge.some((item) => item.id === node.config?.knowledgeId && item.sources?.some((source) => source.status === "ready"))) blockers.push({ nodeId: node.id, title: `${node.title}: choose ready knowledge.` });
      if (node.type === "handoff" && !teams.some((item) => item.id === node.config?.teamId && item.inboxEnabled)) blockers.push({ nodeId: node.id, title: `${node.title}: enable a team inbox.` });
    });
    return { blockers, disconnected };
  }, [nodes, connection, actions, knowledge, teams, aiIntentAvailable]);
  const issuesByNode = useMemo(() => {
    const map = {};
    review.blockers.forEach((b) => {
      if (b.nodeId) map[b.nodeId] = (map[b.nodeId] || 0) + 1;
    });
    return map;
  }, [review]);

  const availability = {
    channel: connection?.status === "connected",
    action: actions.some((a) => a.status === "configured"),
    knowledge: knowledge.some((k) => k.audience === "customer" && k.sources.some((s) => s.status === "ready")),
    inbox: teams.some((t) => t.inboxEnabled),
  };

  const updateNode = (nodeId, patch) => {
    if (patch.laneCount) {
      const group = groupFor(nodes, nodes.find(n => n.id === nodeId));
      apply([...nodes.filter(n => !group.includes(n)), ...resize(group, patch.laneCount, actions)]);
      return;
    }
    apply(nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)));
  };

  const addStep = (type, sourceId = selected?.id, branchKey) => {
    if (!demo && !connection?.steps?.includes(type)) return;
    const source = nodes.find((node) => node.id === sourceId);
    if (!source) return;
    const available = sources(source);
    if (!available.length) {
      toast({ title: "This step ends the run", description: "Pick a step with a branch before adding another." });
      return;
    }
    let newNode = createNode(type, {
      actionKey: actions.find((a) => a.status === "configured")?.key || actions[0]?.key,
      knowledgeId: knowledge.find((k) => k.audience === "customer")?.id,
      teamId: teams[0]?.id,
      automationId: automations.find((a) => a.id !== automation.id)?.id,
    });

    if (!demo && type === "message") newNode.config.blocks[0].text = "";
    const target = available.find(b => b.key === branchKey) || available.find(b => !b.to) || available[0];
    const displaced = target.to;
    if (!demo && ["background", "action"].includes(type)) {
      const spec = actions.find(a => type === "action" || a.idempotent || a.readOnly);
      newNode = configure(newNode, spec, "result");
      if (type === "action") newNode.branches = outcomes();
    }
    const nextNodes = nodes.map(n => n.id !== source.id ? n : {
      ...n, branches: n.branches.map(b => b.key === target.key ? { ...b, to: newNode.id } : b),
      config: n.config.options ? { ...n.config, options: n.config.options.map(o =>
        o.id === target.key ? { ...o, to: newNode.id } : o) } : n.config,
    });
    if (type === "fork") nextNodes.push(...buildGroup(newNode, actions, displaced));
    else {
      if (displaced && newNode.branches.length) newNode.branches[0].to = displaced;
      nextNodes.push(newNode);
    }
    apply(nextNodes);
    setSelectedId(newNode.id);
    setRightTab("edit");
    setMobileTab("edit");
    toast({ title: "Step added", description: "Connected to " + target.label });
  };

  const connect = (sourceId, output, targetId) => {
    const source = nodes.find(n => n.id === sourceId);
    if (!source || sourceId === targetId) return;
    if (targetId && !nodes.some(n => n.id === targetId && n.type !== "trigger")) return;
    const config = { ...source.config };
    let branches = source.branches || [];
    if (output.option) {
      config.options = config.options.map(o => o.id === output.key ? { ...o, to: targetId } : o);
    } else {
      if (!branches.some(b => b.key === output.key)) branches = [...branches, output];
      branches = branches.map(b => b.key === output.key ? { ...b, to: targetId } : b);
      if (source.type === "trigger" && output.key === "default") config.defaultReply = Boolean(targetId);
    }
    updateNode(sourceId, { config, branches });
  };

  const deleteNode = (nodeId) => {
    const group = groupFor(nodes, nodes.find(n => n.id === nodeId));
    const removed = new Set(group.map(n => n.id));
    const next = nodes
      .filter((n) => !removed.has(n.id))
      .map((n) => ({
        ...n,
        branches: (n.branches || []).map((b) => (removed.has(b.to) ? { ...b, to: null } : b)),
        config: n.config?.options
          ? { ...n.config, options: n.config.options.map((o) => (removed.has(o.to) ? { ...o, to: null } : o)) }
          : n.config,
      }));
    apply(next);
    if (removed.has(selectedId)) setSelectedId(next.find((n) => n.type === "trigger")?.id || next[0]?.id || null);
  };

  const duplicateNode = (nodeId) => {
    if (!demo && nodes.find(n => n.id === nodeId)?.type === "trigger") return;
    const source = nodes.find((n) => n.id === nodeId);
    if (!source) return;
    const group = groupFor(nodes, source);
    if (group.length > 1) {
      const copies = placeCopies(nodes, copyGroup(group));
      apply([...nodes, ...copies]);
      setSelectedId(copies[0].id);
      return;
    }
    const copy = {
      ...JSON.parse(JSON.stringify(source)),
      id: `n_${Math.random().toString(36).slice(2, 8)}`,
      title: `${source.title} copy`,
    };
    copy.branches = (copy.branches || []).map((b) => ({ ...b, to: null }));
    if (copy.config?.options) {
      copy.config.options = copy.config.options.map((o) => ({ ...o, to: null }));
    }
    apply([...nodes, ...placeCopies(nodes, [copy])]);
    setSelectedId(copy.id);
    toast({ title: "Step duplicated", description: "Its branches are unconnected until you rewire them." });
  };

  const jumpToNode = (nodeId) => {
    setSearch("");
    setSelectedId(nodeId);
    setRightTab("edit");
    setPublishOpen(false);
    setMobileTab("edit");
  };

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (!automation) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Workflow className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-3 text-lg">This automation isn't in this application</h1>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          Switch application in the sidebar, or pick an automation from the list.
        </p>
        <Button asChild className="mt-4">
          <Link to="/automations">Back to automations</Link>
        </Button>
      </div>
    );
  }

  const saveLabel = saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Saved";

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="shrink-0 border-b border-border bg-card">
        <div className="flex items-center gap-2 px-3 pt-2.5">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8 shrink-0">
            <Link to="/automations" aria-label="Back to automations">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
              Automations / {automation.folder}
            </p>
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold leading-tight">{automation.name}</h1>
              <StatusPill tone={automation.status === "live" ? "green" : "amber"}>
                {automation.status === "live" ? "Published version available" : "Draft"}
              </StatusPill>
            </div>
          </div>
          <span
            className="hidden items-center gap-1 text-[10.5px] text-muted-foreground sm:flex"
            role="status"
            aria-live="polite"
          >
            {saveState === "saving" ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : saveState === "error" ? <CloudOff className="h-3 w-3 text-rose-500" aria-hidden="true" /> : <Cloud className="h-3 w-3 text-emerald-600" aria-hidden="true" />}
            {saveLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 pt-2">
          <div className="flex items-center rounded-lg border border-border">
            <button
              type="button"
              onClick={undo}
              disabled={!past.length}
              className="flex h-8 w-8 items-center justify-center rounded-l-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
              aria-label="Undo"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!future.length}
              className="flex h-8 w-8 items-center justify-center rounded-r-lg border-l border-border text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
              aria-label="Redo"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a step"
              aria-label="Find a step on the canvas"
              className="h-8 w-[150px] rounded-lg border border-border bg-card pl-7 pr-2 text-[11.5px] focus:w-[190px]"
            />
          </div>

          <AddStepMenu
            onAdd={addStep}
            contextLabel={selected?.title}
            connection={connection}
            availability={availability}
            actions={actions}
            outputs={sources(selected)}
            disabled={!sources(selected).length}
          />

          <div className="ml-auto flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 md:hidden"
              onClick={() => setMobileTab("preview")}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
            </Button>
            <Button
              size="sm"
              className="h-9 gap-1.5"
              disabled={saveState !== "saved"} onClick={() => setPublishOpen(true)}
            >
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Review & publish</span>
              <span className="sm:hidden">Publish</span>
            </Button>
          </div>
        </div>
        {review.blockers.length > 0 && (
          <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-900">
            <span className="font-semibold">{review.blockers.length} blocker{review.blockers.length === 1 ? "" : "s"}</span>
            <span className="truncate">{review.blockers[0].title} — open review before publishing.</span>
          </div>
        )}
      </header>

      <Tabs value={mobileTab} onValueChange={setMobileTab} className="flex min-h-0 flex-1 flex-col md:hidden">
        <TabsList className="mx-3 mt-2 grid grid-cols-3">
          <TabsTrigger value="steps" className="gap-1 text-[11.5px]">
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" /> Steps
          </TabsTrigger>
          <TabsTrigger value="edit" className="gap-1 text-[11.5px]">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1 text-[11.5px]">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Preview
          </TabsTrigger>
        </TabsList>
        <TabsContent value="steps" className="yc-scroll mt-0 flex-1 overflow-y-auto px-3 py-3">
          <StepsList
            nodes={nodes}
            selectedId={selectedId}
            onSelect={(nodeId) => {
              setSelectedId(nodeId);
              setMobileTab("edit");
            }}
          />
        </TabsContent>
        <TabsContent value="edit" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <Inspector
            node={selected}
            nodes={nodes}
            automationId={automation.id}
            onUpdate={(patch) => selected && updateNode(selected.id, patch)}
            onDelete={deleteNode}
            onDuplicate={duplicateNode}
          />
        </TabsContent>
        <TabsContent value="preview" className="mt-0 min-h-0 flex-1 overflow-hidden p-3">
          {demo ? <PreviewChat automation={automation} nodes={nodes} channel="waha" framed className="h-full" /> : <DraftPreview nodes={nodes} />}
        </TabsContent>
      </Tabs>

      <div className="hidden min-h-0 flex-1 md:flex">
        <div className="min-w-0 flex-1">
          <AutomationCanvas
            nodes={nodes}
            selectedId={selectedId}
            onSelect={(nodeId) => {
              setSelectedId(nodeId);
              setRightTab("edit");
            }}
            onEdit={nodeId => {
              setSelectedId(nodeId);
              setRightTab("edit");
              requestAnimationFrame(() => {
                const field = editorPanel.current?.querySelector("[data-step-editor]");
                field?.focus();
                field?.select();
              });
            }}
            search={search}
            disconnected={review.disconnected}
            issues={issuesByNode}
            onConnect={connect}
            onMoveNode={(nodeId, position) => apply(nodes.map((node) => node.id === nodeId ? { ...node, position } : node))}
            onDuplicateNode={duplicateNode}
            onDeleteNode={deleteNode}
            onAddStep={addStep}
          />
        </div>
        <div role="separator" aria-label="Resize step editor" aria-orientation="vertical" aria-valuemin={300} aria-valuemax={680} aria-valuenow={inspectorWidth} tabIndex={0} onPointerDown={(event) => { event.preventDefault(); setResizingInspector(true); }} onKeyDown={(event) => { if (event.key === 'ArrowLeft') setInspectorWidth((width) => Math.min(680, width + 20)); if (event.key === 'ArrowRight') setInspectorWidth((width) => Math.max(300, width - 20)); }} className="group z-20 hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center bg-background hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:flex" title="Drag to resize editor"><span className="h-12 w-1 rounded-full bg-border group-hover:bg-primary"/></div>
        <aside ref={editorPanel} style={{ width: inspectorWidth }} className="flex min-w-[300px] max-w-[680px] shrink-0 flex-col border-l border-border bg-card">
          <Tabs value={rightTab} onValueChange={setRightTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-3 mt-3 grid grid-cols-2">
              <TabsTrigger value="edit" className="gap-1 text-[11.5px]">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> Edit step
              </TabsTrigger>
              <TabsTrigger value="preview" className="gap-1 text-[11.5px]">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
              </TabsTrigger>
            </TabsList>
            <TabsContent value="edit" className="mt-0 min-h-0 flex-1 overflow-hidden">
              <Inspector
                node={selected}
                nodes={nodes}
                automationId={automation.id}
                onUpdate={(patch) => selected && updateNode(selected.id, patch)}
                onDelete={deleteNode}
                onDuplicate={duplicateNode}
              />
            </TabsContent>
            <TabsContent value="preview" className="mt-0 min-h-0 flex-1 overflow-hidden p-3">
              {demo ? <PreviewChat automation={automation} nodes={nodes} channel="waha" framed className="h-full" /> : <DraftPreview nodes={nodes} />}
            </TabsContent>
          </Tabs>
        </aside>
      </div>

      {publishOpen && <PublishDialog
        key={automation.id + "/" + automation.draft_revision}
        blockers={review.blockers}
        saved={saveState === "saved"}
        open={publishOpen}
        onOpenChange={setPublishOpen}
        automation={automation}
        nodes={nodes}
        onJumpToNode={jumpToNode}
      />}

      {demo && <div className="pointer-events-none fixed bottom-3 left-1/2 z-40 hidden -translate-x-1/2 lg:block">
        <span className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-1 text-[10px] text-muted-foreground shadow-sm">
          <DemoBadge>Prototype</DemoBadge>
          Publish records a version locally. No WhatsApp session is contacted.
        </span>
      </div>}
    </div>
  );
}



