import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search, Workflow, MoreHorizontal, Copy, Play, ArrowRight, Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/use-toast";
import { useYimy } from "@/lib/yimy/store";
import { STARTER_TEMPLATES } from "@/lib/yimy/mockData";
import { buildStarterFlow } from "@/lib/yimy/starters";
import { PageHeader, StatusPill, EmptyState, DemoBadge } from "@/components/yimy/primitives";
import { timeAgo } from "@/lib/yimy/format";
import { automationStatus } from "@/lib/yimy/labels";
import { cn } from "@/lib/utils";

export default function Automations() {
  const { automations, connections, actions, application, createAutomation, duplicateAutomation } = useYimy();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [folder, setFolder] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [templateKey, setTemplateKey] = useState("laundry_pickup");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const folders = useMemo(() => [...new Set(automations.map((a) => a.folder))], [automations]);

  const filtered = automations.filter((a) => {
    const matchSearch = !search.trim() || a.name.toLowerCase().includes(search.toLowerCase()) || a.tags.join(" ").toLowerCase().includes(search.toLowerCase());
    const matchStatus = status === "all" || a.status === status;
    const matchFolder = folder === "all" || a.folder === folder;
    return matchSearch && matchStatus && matchFolder;
  });

  const connectionLabel = (id) => connections.find((c) => c.id === id)?.label || "No connection";
  const triggerSummary = (automation) => {
    const trigger = automation.nodes?.find((n) => n.type === "trigger");
    if (!trigger) return "No trigger";
    const keywords = (trigger.config.keywords || []).slice(0, 3).join(", ");
    return trigger.config.match === "event" ? "Event trigger" : keywords || "No phrases";
  };

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const template = STARTER_TEMPLATES.find((t) => t.key === templateKey);
      const result = await createAutomation({
        name: name.trim(),
        description: template?.description,
        folder: "Drafts",
        tags: template?.uses || [],
        connectionId: application?.connectionId,
        nodes: buildStarterFlow({
          connectionId: application?.connectionId,
          templateKey,
          templateName: template?.name,
          actionKey: actions.find((a) => a.status === "configured")?.key,
        }),
      });
      setDialogOpen(false);
      setName("");
      toast({ title: "Automation created", description: "A starter flow is ready to edit." });
      navigate(`/automations/${result.id}`);
    } catch (err) {
      toast({ title: "Could not create automation", description: err.message });
    } finally {
      setCreating(false);
    }
  };

  const duplicate = async (id) => {
    const copy = await duplicateAutomation(id);
    toast({ title: "Duplicated as draft", description: `${copy.name} — nothing is live until you publish it.` });
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      <PageHeader
        eyebrow={`${application?.name} · automations`}
        title="Automations"
        description="Customer journeys that start from a message or event and continue through steps you control."
        actions={
          <Button className="h-9 gap-1.5" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New automation
          </Button>
        }
      />

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or tag"
            className="h-9 pl-8 text-[12px]"
            aria-label="Search automations"
          />
        </div>
        <div className="flex gap-2">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 w-[120px] text-[11.5px]" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="live">Live</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
            </SelectContent>
          </Select>
          <Select value={folder} onValueChange={setFolder}>
            <SelectTrigger className="h-9 w-[140px] text-[11.5px]" aria-label="Filter by folder">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All folders</SelectItem>
              {folders.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10.5px] uppercase tracking-[0.1em] text-muted-foreground">Folders</span>
        {["all", ...folders].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFolder(f)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
              folder === f ? "border-primary/40 bg-accent text-accent-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            {f !== "all" && <Folder className="h-2.5 w-2.5" aria-hidden="true" />}
            {f === "all" ? "All" : f}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
          <DemoBadge>Seeded runs</DemoBadge>
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title="No automations match"
          description="Try a different filter, or start from a template."
          action={
            <Button size="sm" onClick={() => setDialogOpen(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New automation
            </Button>
          }
          className="bg-card"
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((automation) => {
            const state = automationStatus[automation.status] || automationStatus.draft;
            return (
              <li key={automation.id} className="yc-card transition-shadow hover:shadow-md">
                <div className="flex flex-col gap-3 p-3.5 md:flex-row md:items-center md:px-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                      <Workflow className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/automations/${automation.id}`} className="truncate text-[13.5px] font-semibold text-foreground hover:text-primary">
                          {automation.name}
                        </Link>
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                        {automation.versions?.[0] && (
                          <span className="text-[10px] text-muted-foreground">v{automation.versions[0].version} live</span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[11.5px] text-muted-foreground">{automation.description}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                        <span className="truncate">Trigger: {triggerSummary(automation)}</span>
                        <span className="truncate">{connectionLabel(automation.connectionId)}</span>
                        <span className="flex items-center gap-1">
                          <Folder className="h-2.5 w-2.5" aria-hidden="true" /> {automation.folder}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 md:w-[210px] md:justify-end">
                    <div className="text-right">
                      <p className="text-[11px] font-semibold text-foreground">{automation.runs7d} runs</p>
                      <p className="text-[10px] text-muted-foreground">Updated {timeAgo(automation.updatedAt)}</p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-8 gap-1">
                      <Link to={`/automations/${automation.id}`}>
                        Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                          aria-label={`More actions for ${automation.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/test?automation=${automation.id}`} className="gap-2">
                            <Play className="h-3.5 w-3.5" aria-hidden="true" /> Test journey
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => duplicate(automation.id)} className="gap-2">
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Duplicate
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>New automation</DialogTitle>
            <DialogDescription>Pick a starter journey. You can change every step afterwards.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="automation-name" className="text-[11px]">
                Automation name
              </Label>
              <Input
                id="automation-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Weekend pickup requests"
                className="h-9 text-[12px]"
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-foreground">Starter template</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {STARTER_TEMPLATES.map((template) => (
                  <button
                    key={template.key}
                    type="button"
                    onClick={() => setTemplateKey(template.key)}
                    aria-pressed={templateKey === template.key}
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition-colors",
                      templateKey === template.key ? "border-primary bg-accent/50" : "border-border hover:bg-secondary/60"
                    )}
                  >
                    <p className="text-[12px] font-semibold text-foreground">{template.name}</p>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">{template.description}</p>
                    <p className="mt-1 text-[9.5px] text-muted-foreground">{template.uses.join(" · ")}</p>
                  </button>
                ))}
              </div>
            </div>
            <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50/60 px-2.5 py-2 text-[10.5px] leading-snug text-amber-900">
              The template adds a working starter flow with demo steps. Nothing is published or sent.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={create} disabled={!name.trim() || creating}>
              {creating ? "Creating…" : "Create draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}