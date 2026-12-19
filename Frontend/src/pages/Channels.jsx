import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Plug, CheckCircle2, Circle, QrCode, Webhook, Radio, ArrowRight, ShieldCheck, Lock, ChevronDown, Smartphone, Globe, MessageSquare, FlaskConical, Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { useYimy } from "@/lib/yimy/store";
import { PageHeader, SectionCard, StatusPill, DemoBadge, Meta, Note } from "@/components/yimy/primitives";
import { CAPABILITY_PROFILES } from "@/lib/yimy/mockData";
import { connectionStatus } from "@/lib/yimy/labels";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "session", label: "Connect workspace session", detail: "A WAHA session owned by this workspace.", icon: Plug },
  { key: "scan", label: "Scan the QR / connect", detail: "Simulated pairing — no camera or phone involved.", icon: QrCode },
  { key: "webhook", label: "Verify webhook", detail: "Inbound events verified for this workspace.", icon: Webhook },
  { key: "test", label: "Test inbound and outbound", detail: "Simulated round trip to check capabilities.", icon: Radio },
];

const CONTENT_LABELS = [
  { key: "text", label: "Text" }, { key: "image", label: "Images" }, { key: "document", label: "Documents" },
  { key: "video", label: "Video" }, { key: "audio", label: "Audio" }, { key: "location", label: "Location" },
  { key: "contact", label: "Contact cards" }, { key: "buttons", label: "Buttons" }, { key: "list", label: "Lists" },
  { key: "poll", label: "Polls" }, { key: "mixed_buttons", label: "Media + buttons" }, { key: "carousel", label: "Carousels" }, { key: "template", label: "Templates" },
];
const PROVIDER_LABELS = { waha: "WAHA", meta: "Meta", web: "Web chat", sms: "SMS" };

export default function Channels() {
  const { connections, application } = useYimy();
  const { toast } = useToast();
  const [advanced, setAdvanced] = useState(false);
  const [tested, setTested] = useState(false);
  const [testing, setTesting] = useState(false);

  const waha = connections.find((c) => c.provider === "waha");
  const meta = connections.find((c) => c.provider === "meta");
  const others = connections.filter((c) => !["waha", "meta"].includes(c.provider));

  const runTest = () => {
    setTesting(true);
    setTimeout(() => {
      setTesting(false);
      setTested(true);
      toast({ title: "Round trip simulated", description: "Inbound and outbound both render text and buttons. No WhatsApp message was sent." });
    }, 900);
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      <PageHeader
        eyebrow={`${application?.name} · channels & connections`}
        title="Channels & connections"
        description="A channel is where customers message. A connection is the account serving it for this workspace."
        meta={<DemoBadge>Nothing connects to WhatsApp</DemoBadge>}
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <section className="yc-card overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">WhatsApp via WAHA</h2>
                  <p className="text-[11px] text-muted-foreground">Tenant-owned session · {waha?.account}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill tone={connectionStatus[waha?.status]?.tone || "green"}>Connected</StatusPill>
                <StatusPill tone="green" dot={false}>Healthy</StatusPill>
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="mb-3 rounded-lg border border-dashed border-primary/30 bg-accent/40 px-3 py-2">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
                  <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" /> Isolated tenant session
                </p>
                <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
                  The hosted WAHA service can serve many customers only through separate workspace-owned sessions. One logged-in WhatsApp identity is never shared between workspaces, and no other workspace can see this account or its messages.
                </p>
              </div>

              <ol className="space-y-1.5">
                {STEPS.map((step, index) => {
                  const done = step.key === "test" ? tested : true;
                  const Icon = step.icon;
                  return (
                    <li key={step.key} className="flex items-start gap-2.5 rounded-lg border border-border px-2.5 py-2">
                      <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full", done ? "bg-emerald-50 text-emerald-700" : "bg-secondary text-muted-foreground")}>
                        {done ? <Check className="h-3 w-3" aria-hidden="true" /> : <Icon className="h-3 w-3" aria-hidden="true" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-semibold text-foreground">
                          {index + 1}. {step.label}
                        </p>
                        <p className="text-[10px] leading-snug text-muted-foreground">{step.detail}</p>
                      </div>
                      {step.key === "test" && (
                        <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-[10.5px]" onClick={runTest} disabled={testing}>
                          {testing ? "Testing…" : tested ? "Test again" : "Run test"}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ol>
              {tested && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2">
                  <p className="text-[10.5px] font-semibold text-emerald-900">Simulated result: text, buttons and lists delivered in both directions.</p>
                  <p className="text-[10px] text-emerald-900/80">Webhook returned 200 · capability profile read from the connection. Nothing was sent to a real phone.</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2">
              <DemoBadge>Connection data is mock</DemoBadge>
              <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
                <Lock className="h-2.5 w-2.5" aria-hidden="true" /> Session secrets stay on the server
              </span>
            </div>
          </section>

          <SectionCard
            title="Provider capability profile"
            description="Rich content differs by provider. A flow using an unsupported type is blocked or falls back."
            bodyClassName="p-0"
          >
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="border-b border-border bg-secondary/40">
                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Content</th>
                    {["WAHA", "Meta (later)", "Web chat", "SMS"].map((label) => (
                      <th key={label} className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CONTENT_LABELS.map((row) => (
                    <tr key={row.key} className="border-b border-border last:border-0">
                      <td className="px-3 py-1.5 text-[11px] text-foreground">{row.label}</td>
                      {["waha", "meta", "web", "sms"].map((provider) => {
                        const supported = CAPABILITY_PROFILES[provider].supported[row.key];
                        return (
                          <td key={provider} className="px-2 py-1.5 text-center">
                            <span className={cn("inline-flex h-4 w-4 items-center justify-center rounded-full", supported ? "bg-emerald-50 text-emerald-700" : "bg-secondary text-muted-foreground")}>
                              {supported ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : <Minus className="h-2.5 w-2.5" aria-hidden="true" />}
                              <span className="sr-only">{supported ? "supported" : "not supported"}</span>
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-border sm:hidden">
              {CONTENT_LABELS.map((row) => {
                const providers = ["waha", "meta", "web", "sms"].filter((p) => CAPABILITY_PROFILES[p].supported[row.key]);
                return (
                  <li key={row.key} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] text-foreground">{row.label}</span>
                    <span className="flex flex-wrap justify-end gap-1">
                      {providers.length ? (
                        providers.map((p) => (
                          <span key={p} className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-medium text-emerald-800">
                            {PROVIDER_LABELS[p]}
                          </span>
                        ))
                      ) : (
                        <span className="text-[9.5px] text-muted-foreground">Not supported</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        </div>

        <div className="min-w-0 space-y-4">
          <SectionCard title="Connection details">
            <Meta label="Connection">{waha?.label}</Meta>
            <Meta label="Channel">WhatsApp</Meta>
            <Meta label="Provider">WAHA (workspace session)</Meta>
            <Meta label="Health">{waha?.health}</Meta>
            <Meta label="Last event">{waha?.lastEvent}</Meta>
            <Meta label="Webhook">{waha?.webhookVerified ? "Verified" : "Not verified"}</Meta>
            <button
              type="button"
              onClick={() => setAdvanced((v) => !v)}
              className="mt-2 flex w-full items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-secondary"
            >
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3 text-muted-foreground" aria-hidden="true" /> Advanced setup
              </span>
              <ChevronDown className={cn("h-3 w-3 transition-transform", advanced && "rotate-180")} aria-hidden="true" />
            </button>
            {advanced && (
              <div className="mt-2 space-y-1.5 rounded-lg bg-secondary/60 px-2.5 py-2">
                <p className="font-mono text-[10px] text-muted-foreground">session id · ••••-7c31</p>
                <p className="font-mono text-[10px] text-muted-foreground">webhook url · /hooks/waha/••••</p>
                <p className="text-[10px] leading-snug text-muted-foreground">
                  Implementers manage these values from the server. No secret is ever stored in the browser or shown in the flow editor.
                </p>
              </div>
            )}
            <div className="mt-3">
              <Note>Only this workspace can use this session. Switching workspace in the sidebar hides it completely.</Note>
            </div>
          </SectionCard>

          <section className="yc-card p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-foreground">Meta WhatsApp Business</h2>
                  <p className="text-[10.5px] text-muted-foreground">Separate provider connection</p>
                </div>
              </div>
              <StatusPill tone="neutral">Planned</StatusPill>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">
              Adds template approval, carousels and Meta-hosted messaging. The setup path is a Meta authorization and onboarding flow — business verification, phone number and display name. It is not a form for pasting API keys.
            </p>
            <Button variant="outline" size="sm" className="mt-2 h-8 w-full" disabled>
              Coming later
            </Button>
          </section>

          <SectionCard title="Other channels" description="Planned or preview only">
            <ul className="space-y-1.5">
              {others.map((conn) => (
                <li key={conn.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2">
                  {conn.channel === "web" ? <Globe className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> : <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-medium text-foreground">{conn.label}</p>
                    <p className="truncate text-[10px] text-muted-foreground">{conn.account}</p>
                  </div>
                  <StatusPill tone={conn.status === "available" ? "sky" : "neutral"}>{conn.status === "available" ? "Preview" : "Planned"}</StatusPill>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-start gap-1 rounded-lg bg-secondary/60 px-2 py-1.5 text-[10px] leading-snug text-muted-foreground">
              <FlaskConical className="mt-0.5 h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              Planned channels have no connect action. Preview channels are for testing the flow only.
            </div>
          </SectionCard>

          <SectionCard title="Need a change?" description="Advanced configuration lives with your implementer">
            <Button asChild variant="outline" size="sm" className="h-8 w-full gap-1">
              <Link to="/settings">
                Team & roles <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </Button>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
