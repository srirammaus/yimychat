import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Play, ExternalLink, FlaskConical, ShieldCheck, Timer, UserRoundCheck, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useYimy } from "@/lib/yimy/store";
import PreviewChat from "@/components/yimy/PreviewChat";
import { PageHeader, SectionCard, DemoBadge, Note, Meta } from "@/components/yimy/primitives";

const OUTCOMES = [
  { value: "success", label: "Success" },
  { value: "business_error", label: "Business error" },
  { value: "technical_error", label: "Timeout" },
];

export default function TestLab() {
  const [searchParams] = useSearchParams();
  const { automations, contacts, actions } = useYimy();
  const [automationId, setAutomationId] = useState(searchParams.get("automation") || "");
  const [channel, setChannel] = useState("waha");
  const [results, setResults] = useState({});
  const [aiOutcome, setAiOutcome] = useState("answer");
  const [inboxAvailable, setInboxAvailable] = useState(true);
  const [contactId, setContactId] = useState("");

  useEffect(() => {
    if (!automationId && automations[0]) setAutomationId(automations[0].id);
  }, [automations, automationId]);

  useEffect(() => {
    if (!contactId && contacts[0]) setContactId(contacts[0].id);
  }, [contacts, contactId]);

  const automation = automations.find((a) => a.id === automationId) || automations[0];
  const trigger = automation?.nodes?.find((n) => n.type === "trigger");
  const keywords = trigger?.config?.keywords || [];
  const actionKeys = [...new Set((automation?.nodes || []).filter((n) => n.type === "action").map((n) => n.config?.actionKey).filter(Boolean))];
  const hasAi = (automation?.nodes || []).some((n) => n.type === "ai");

  return (
    <div className="mx-auto max-w-[1240px] space-y-4 px-4 py-5 md:px-8 md:py-7">
      <PageHeader
        eyebrow="Test & preview lab"
        title="Walk the journey before publishing"
        description="Type a trigger, tap choices, try a failure and see why each step happened. Everything is simulated."
        actions={
          <>
            {automation && (
              <Button asChild variant="outline" size="sm" className="h-9 gap-1">
                <Link to={`/automations/${automation.id}`}>
                  Open builder <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </Button>
            )}
            <DemoBadge>No live sends</DemoBadge>
          </>
        }
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_352px]">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">Automation</span>
            <Select value={automation?.id || ""} onValueChange={setAutomationId}>
              <SelectTrigger className="h-8 w-full text-[11.5px] sm:w-[240px]" aria-label="Choose automation">
                <SelectValue placeholder="Choose an automation" />
              </SelectTrigger>
              <SelectContent>
                {automations.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
              <FlaskConical className="h-3 w-3" aria-hidden="true" /> Preview uses the current draft
            </span>
          </div>

          {automation ? (
            <div className="h-[600px]">
              <PreviewChat
                automation={automation}
                nodes={automation.nodes}
                channel={channel}
                onChannelChange={setChannel}
                actionResults={results}
                onActionResultsChange={setResults}
                aiOutcome={aiOutcome}
                onAiOutcomeChange={setAiOutcome}
                showResultControls={false}
                contactId={contactId}
                inboxAvailable={inboxAvailable}
                framed
                className="h-full"
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-[12px] text-muted-foreground">
              No automation to test yet.
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <SectionCard title="Who is messaging" icon={UserRoundCheck}>
            <label className="text-[10.5px] font-medium text-muted-foreground" htmlFor="test-contact">Demo customer</label>
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger id="test-contact" className="mt-1 h-8 text-[11.5px]">
                <SelectValue placeholder="Choose a contact" />
              </SelectTrigger>
              <SelectContent>
                {contacts.map((contact) => (
                  <SelectItem key={contact.id} value={contact.id}>
                    {contact.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="mt-2 flex items-center justify-between rounded-lg border border-border px-2 py-1.5">
              <div className="min-w-0 pr-2">
                <p className="text-[10.5px] font-medium text-foreground">Team available for handoff</p>
                <p className="text-[9.5px] leading-snug text-muted-foreground">Turn off to test the automated fallback.</p>
              </div>
              <Switch checked={inboxAvailable} onCheckedChange={setInboxAvailable} aria-label="Simulate team availability" />
            </div>
          </SectionCard>

          <SectionCard title="Try these messages" icon={Play}>
            <div className="flex flex-wrap gap-1.5">
              {(keywords.length ? keywords : ["hi"]).slice(0, 6).map((keyword) => (
                <span key={keyword} className="rounded-full border border-border bg-secondary/50 px-2 py-0.5 font-mono text-[10px] text-foreground">
                  {keyword}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-muted-foreground">
              Type one into the chat to start a run. Try an unmatched message to see the default reply.
            </p>
          </SectionCard>

          {actionKeys.length > 0 && (
            <SectionCard title="Simulate action results" icon={Zap}>
              <div className="space-y-1.5">
                {actionKeys.map((key) => {
                  const action = actions.find((a) => a.key === key);
                  return (
                    <label key={key} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[10.5px] text-muted-foreground">{action?.name || key}</span>
                      <select
                        value={results[key] || "success"}
                        onChange={(e) => setResults({ ...results, [key]: e.target.value })}
                        className="h-7 rounded border border-border bg-card px-1 text-[10px]"
                        aria-label={`Result for ${key}`}
                      >
                        {OUTCOMES.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[9.5px] leading-snug text-muted-foreground">Restart the preview after changing a result.</p>
            </SectionCard>
          )}

          {hasAi && (
            <SectionCard title="AI step" icon={Sparkles}>
              <label className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-muted-foreground">Answer</span>
                <select
                  value={aiOutcome}
                  onChange={(e) => setAiOutcome(e.target.value)}
                  className="h-7 rounded border border-border bg-card px-1 text-[10px]"
                >
                  <option value="answer">From knowledge</option>
                  <option value="no_answer">No answer → fallback</option>
                </select>
              </label>
              <Note tone="purple" className="mt-2">
                The AI answer is a mock. Live order status always comes from a business action, never from AI.
              </Note>
            </SectionCard>
          )}

          <SectionCard title="No reply & timing" icon={Timer}>
            <p className="text-[10.5px] leading-relaxed text-muted-foreground">
              While the preview waits for a choice or an answer, use “No reply” under the chat to trigger the timeout path. Delays are skipped instantly and recorded in the trace.
            </p>
            <div className="mt-2 rounded-lg bg-secondary/60 px-2 py-1.5">
              <Meta label="Version">draft v{automation?.versions?.[0]?.version ? automation.versions[0].version + 1 : 1}</Meta>
              <Meta label="Trace">Chat → Why</Meta>
            </div>
          </SectionCard>

          <div className="flex items-start gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-[10px] leading-snug text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            Choice taps use stable option IDs, so editing a visible label never sends an old tap to the wrong branch.
          </div>
        </div>
      </div>
    </div>
  );
}