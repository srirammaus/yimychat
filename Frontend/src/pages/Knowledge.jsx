import React, { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Plus, Upload, FileText, AlertTriangle, Loader2, CheckCircle2, Sparkles, Lock, Users, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { useYimy } from "@/lib/yimy/store";
import { PageHeader, StatusPill, SectionCard, DemoBadge, Note, Meta, EmptyState } from "@/components/yimy/primitives";
import { sourceStatus } from "@/lib/yimy/labels";
import { timeAgo } from "@/lib/yimy/format";
import { cn } from "@/lib/utils";

const ICONS = { ready: CheckCircle2, processing: Loader2, failed: AlertTriangle };

export default function Knowledge() {
  const { knowledge, automations, application, addKnowledgeCollection, addKnowledgeSource, db } = useYimy();
  const { toast } = useToast();
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState({ name: "", audience: "customer", description: "" });
  const [saving, setSaving] = useState(false);
  const [uploadFor, setUploadFor] = useState(null);
  const [sourceName, setSourceName] = useState("care-guide.pdf");

  const [testCollection, setTestCollection] = useState(knowledge.find((k) => k.audience === "customer")?.id || "");
  const [question, setQuestion] = useState("How should I wash a silk kurta?");
  const [answer, setAnswer] = useState(null);
  const [noAnswer, setNoAnswer] = useState(false);

  const collection = knowledge.find((k) => k.id === testCollection) || null;
  const demo = collection ? db?.aiAnswers?.[collection.id] : null;
  const ready = collection?.sources.some((s) => s.status === "ready");

  const aiSteps = automations.flatMap((automation) =>
    (automation.nodes || [])
      .filter((n) => n.type === "ai")
      .map((node) => ({ automation, node }))
  );

  const createCollection = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await addKnowledgeCollection({ name: form.name.trim(), audience: form.audience, description: form.description });
      setNewOpen(false);
      setForm({ name: "", audience: "customer", description: "" });
      toast({ title: "Collection created", description: "Add documents to make it usable by an AI step." });
    } finally {
      setSaving(false);
    }
  };

  const addSource = async () => {
    if (!uploadFor || !sourceName.trim()) return;
    await addKnowledgeSource(uploadFor, { name: sourceName.trim(), type: sourceName.split(".").pop()?.toUpperCase() || "PDF", status: "processing" });
    setUploadFor(null);
    toast({ title: "Source added (demo)", description: "It appears as Processing — no file was actually uploaded." });
  };

  const runTest = () => {
    if (!collection) return;
    if (!ready) {
      setAnswer({ fallback: true, text: "This collection has no ready documents, so the AI step uses its fallback message." });
      return;
    }
    if (noAnswer) {
      setAnswer({ fallback: true, text: demo?.noAnswer || "I can't confirm that from the approved guides. Connecting the team." });
      return;
    }
    setAnswer({
      text: demo?.answer || "Based on the approved guides, this is a simulated answer.",
      citation: demo?.citation || "demo-source.pdf",
    });
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      <PageHeader
        eyebrow={`${application?.name} · knowledge`}
        title="Knowledge"
        description="Approved documents an optional AI step can answer from. Knowledge never changes fixed messages or live business data."
        actions={
          <Button className="h-9 gap-1.5" onClick={() => setNewOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New collection
          </Button>
        }
        meta={<DemoBadge>Uploads and AI answers are simulated</DemoBadge>}
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-3 lg:col-span-2">
          {knowledge.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No knowledge collections"
              description="Only needed when a flow includes an AI step. Fixed messages and business actions work without this."
              className="bg-card"
            />
          ) : (
            knowledge.map((item) => (
              <section key={item.id} className="yc-card p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-[13px] font-semibold text-foreground">{item.name}</h2>
                      <StatusPill tone={item.audience === "customer" ? "sky" : "neutral"}>
                        {item.audience === "customer" ? "Customer-facing" : "Staff only"}
                      </StatusPill>
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">{item.description}</p>
                    <p className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                      <span>{item.sources.length} sources</span>
                      <span>·</span>
                      <span>Updated {timeAgo(item.updatedAt)}</span>
                    </p>
                  </div>
                  <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setUploadFor(item.id)}>
                    <Upload className="h-3 w-3" aria-hidden="true" /> Add source
                  </Button>
                </div>

                <ul className="mt-2.5 divide-y divide-border rounded-lg border border-border">
                  {item.sources.map((source) => {
                    const status = sourceStatus[source.status] || sourceStatus.processing;
                    const Icon = ICONS[source.status] || FileText;
                    return (
                      <li key={source.id} className="flex items-center gap-2 px-2.5 py-2">
                        <Icon
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            source.status === "ready" ? "text-emerald-600" : source.status === "failed" ? "text-rose-600" : "animate-spin text-amber-600"
                          )}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11.5px] font-medium text-foreground">{source.name}</p>
                          <p className="text-[9.5px] text-muted-foreground">
                            {source.type} · {source.size} · added {source.addedAt}
                          </p>
                        </div>
                        <StatusPill tone={status.tone}>{status.label}</StatusPill>
                      </li>
                    );
                  })}
                  {!item.sources.length && <li className="px-2.5 py-2 text-[10.5px] text-muted-foreground">No sources yet.</li>}
                </ul>

                {item.sources.some((s) => s.status === "failed") && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10px] leading-snug text-rose-900">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="flex-1">
                      One source failed to process (demo). Usually a table without headers or a scanned page — retry with a text-based file.
                    </span>
                    <button type="button" onClick={() => setUploadFor(item.id)} className="flex items-center gap-0.5 font-semibold hover:underline">
                      <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" /> Retry
                    </button>
                  </div>
                )}

                {item.audience === "staff" && (
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" /> Staff-only knowledge can't be selected by a customer-facing AI step.
                  </p>
                )}
              </section>
            ))
          )}

          <SectionCard title="Which AI steps use this" description="Knowledge is only relevant where an AI step exists" icon={Sparkles}>
            {aiSteps.length ? (
              <ul className="space-y-1.5">
                {aiSteps.map(({ automation, node }) => {
                  const target = knowledge.find((k) => k.id === node.config.knowledgeId);
                  return (
                    <li key={`${automation.id}-${node.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11.5px] font-medium text-foreground">{node.title}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{automation.name}</p>
                      </div>
                      <StatusPill tone={target ? "sky" : "amber"}>{target ? target.name : "No knowledge"}</StatusPill>
                      <Link to={`/automations/${automation.id}`} className="text-[10px] font-semibold text-primary hover:underline">
                        Open
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[10.5px] text-muted-foreground">
                No flow uses an AI step yet. That is fine — fixed steps and business actions handle most journeys.
              </p>
            )}
          </SectionCard>
        </div>

        <div className="min-w-0 space-y-3">
          <SectionCard title="Try an AI answer" description="Mock test — no model is called" icon={Sparkles}>
            <div className="space-y-2">
              <div className="space-y-1">
                <Label className="text-[10.5px]" htmlFor="kb-test">Collection</Label>
                <Select value={testCollection} onValueChange={setTestCollection}>
                  <SelectTrigger id="kb-test" className="h-8 text-[11.5px]">
                    <SelectValue placeholder="Choose a collection" />
                  </SelectTrigger>
                  <SelectContent>
                    {knowledge.filter((k) => k.audience === "customer").map((k) => (
                      <SelectItem key={k.id} value={k.id}>
                        {k.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10.5px]" htmlFor="kb-question">Customer question</Label>
                <Textarea id="kb-question" value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} className="text-[11.5px]" />
              </div>
              <label className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                <input type="checkbox" checked={noAnswer} onChange={(e) => setNoAnswer(e.target.checked)} className="h-3 w-3 rounded border-border" />
                Simulate “not in knowledge”
              </label>
              <Button size="sm" className="h-8 w-full gap-1" onClick={runTest} disabled={!collection}>
                <Sparkles className="h-3 w-3" aria-hidden="true" /> Run demo answer
              </Button>
              {answer && (
                <div className={cn("rounded-lg border px-2.5 py-2", answer.fallback ? "border-amber-200 bg-amber-50" : "border-purple-200 bg-purple-50")}>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">{answer.fallback ? "No-answer fallback" : "Mock AI answer"}</p>
                  <p className={cn("mt-1 text-[11px] leading-snug", answer.fallback ? "text-amber-950" : "text-purple-950")}>{answer.text}</p>
                  {answer.citation && <p className="mt-1 text-[9.5px] font-medium text-purple-800">Source: {answer.citation}</p>}
                </div>
              )}
              <p className="text-[9.5px] leading-snug text-muted-foreground">
                Documents inform AI answers only. Fixed messages and business action results are never overwritten by knowledge.
              </p>
            </div>
          </SectionCard>

          <SectionCard title="How sources are used" icon={Users}>
            <Meta label="Customer-facing">AI steps in customer flows</Meta>
            <Meta label="Staff only">Internal reference, never sent</Meta>
            <Meta label="Search scope">Selected collection only</Meta>
            <Note className="mt-2">
              Answers always cite a source in this prototype. A real deployment uses the Filly AI/RAG service with PostgreSQL + pgvector behind the scenes.
            </Note>
          </SectionCard>
        </div>
      </div>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>New knowledge collection</DialogTitle>
            <DialogDescription>A collection groups documents for one audience.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="kb-name" className="text-[11px]">Name</Label>
              <Input id="kb-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Garment Care Guides" className="h-9 text-[12px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px]">Audience</Label>
              <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v })}>
                <SelectTrigger className="h-9 text-[11.5px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="customer">Customer-facing</SelectItem>
                  <SelectItem value="staff">Staff only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="kb-desc" className="text-[11px]">What it covers</Label>
              <Textarea id="kb-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="text-[11.5px]" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={createCollection} disabled={!form.name.trim() || saving}>{saving ? "Creating…" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(uploadFor)} onOpenChange={(v) => !v && setUploadFor(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Add a source</DialogTitle>
            <DialogDescription>Demo only — pick a sample file name. Nothing is uploaded.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="source-name" className="text-[11px]">File name</Label>
            <Input id="source-name" value={sourceName} onChange={(e) => setSourceName(e.target.value)} className="h-9 text-[12px]" />
            <p className="flex items-center gap-1 rounded border border-dashed border-border px-2 py-1.5 text-[10px] text-muted-foreground">
              <Upload className="h-3 w-3" aria-hidden="true" /> Real uploads are processed server-side and stored outside the browser.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setUploadFor(null)}>Cancel</Button>
            <Button onClick={addSource} disabled={!sourceName.trim()}>Add source</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}