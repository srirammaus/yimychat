import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Settings as SettingsIcon, UserPlus, ShieldCheck, Check, Minus, Lock, Mail, Users, Inbox, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { useYimy } from "@/lib/yimy/store";
import { useAuth } from "@/lib/AuthContext";
import { PageHeader, SectionCard, StatusPill, DemoBadge, Meta, Note, Avatar } from "@/components/yimy/primitives";
import { cn } from "@/lib/utils";

const roleTone = {
  Owner: "teal",
  "Technical implementer": "indigo",
  Editor: "sky",
  Agent: "amber",
};

export default function Settings() {
  const { db, workspace, applications, application, selectApplication, members, teams, addMember, automations } = useYimy();
  const { user } = useAuth();
  const { toast } = useToast();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Editor");
  const [saving, setSaving] = useState(false);

  const roleDefs = db?.roleDefinitions || [];

  const invite = async () => {
    if (!email.trim()) return;
    setSaving(true);
    try {
      await addMember({
        name: email.split("@")[0].replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        email: email.trim(),
        role,
        seat: role === "Agent" ? "Inbox seat" : "Full",
      });
      setInviteOpen(false);
      setEmail("");
      toast({ title: "Demo invite recorded", description: "No email was sent. Real invitations arrive by email from the platform." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      <PageHeader
        eyebrow="Workspace"
        title="Settings & team"
        description="Membership, plain-language roles and where each application stands."
        actions={
          <Button className="h-9 gap-1.5" onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Invite teammate
          </Button>
        }
        meta={<DemoBadge>Invites are simulated</DemoBadge>}
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <SectionCard title="Team" description={`${members.length} people in ${workspace?.name}`} icon={Users} bodyClassName="p-0">
            <ul className="divide-y divide-border">
              {members.map((member) => (
                <li key={member.id} className="flex flex-wrap items-center gap-2.5 px-4 py-2.5">
                  <Avatar name={member.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-foreground">
                      {member.name}
                      {member.email === user?.email && <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">(you)</span>}
                    </p>
                    <p className="truncate text-[10.5px] text-muted-foreground">{member.email}</p>
                  </div>
                  <StatusPill tone={roleTone[member.role] || "neutral"} dot={false}>
                    {member.role}
                  </StatusPill>
                  <span className="hidden w-[84px] text-right text-[10px] text-muted-foreground sm:block">{member.seat}</span>
                  <span className="hidden w-[92px] text-right text-[10px] text-muted-foreground md:block">{member.lastActive}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-[10px] text-muted-foreground">
              <Mail className="h-3 w-3" aria-hidden="true" /> Demo invitations are recorded locally and never emailed.
            </div>
          </SectionCard>

          <SectionCard title="Roles & permissions" description="Plain language, no policy jargon" icon={ShieldCheck} bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead>
                  <tr className="border-b border-border bg-secondary/40">
                    <th className="px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Role</th>
                    <th className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Secrets</th>
                    <th className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Edit flows</th>
                    <th className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Publish</th>
                    <th className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Inbox</th>
                  </tr>
                </thead>
                <tbody>
                  {roleDefs.map((roleDef) => (
                    <tr key={roleDef.role} className="border-b border-border last:border-0">
                      <td className="px-4 py-2">
                        <p className="text-[11.5px] font-semibold text-foreground">{roleDef.role}</p>
                        <p className="text-[10px] leading-snug text-muted-foreground">{roleDef.plain}</p>
                      </td>
                      {["manageSecrets", "editAutomations", "publish", "inbox"].map((key) => (
                        <td key={key} className="px-2 py-2 text-center">
                          {roleDef[key] ? (
                            <Check className="mx-auto h-3.5 w-3.5 text-emerald-600" aria-label="allowed" />
                          ) : (
                            <Minus className="mx-auto h-3.5 w-3.5 text-muted-foreground" aria-label="not allowed" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Note className="mx-4 mb-3 mt-2">
              Managing secrets is a separate permission from editing flows. Agents only get inbox seats and never see credentials or API addresses.
            </Note>
          </SectionCard>

          <SectionCard title="Inbox staffing" description="Optional module" icon={Inbox} bodyClassName="p-0">
            <ul className="divide-y divide-border">
              {teams.map((team) => (
                <li key={team.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-foreground">{team.name}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {team.inboxEnabled ? team.members.map((m) => `${m.name} (${m.availability})`).join(", ") || "No members yet" : "No inbox enabled"}
                    </p>
                  </div>
                  <StatusPill tone={team.inboxEnabled ? "green" : "neutral"}>{team.inboxEnabled ? "Staffed" : "Off"}</StatusPill>
                  <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-[10.5px]">
                    <Link to="/inbox">Open inbox</Link>
                  </Button>
                </li>
              ))}
              {!teams.length && <li className="px-4 py-3 text-[10.5px] text-muted-foreground">No teams for this application. Handoffs use their offline fallback.</li>}
            </ul>
          </SectionCard>
        </div>

        <div className="min-w-0 space-y-4">
          <SectionCard title="Workspace" icon={Building2}>
            <Meta label="Name">{workspace?.name}</Meta>
            <Meta label="Your role">{workspace?.role}</Meta>
            <Meta label="Plan">{workspace?.plan} (demo)</Meta>
            <Meta label="Region">{workspace?.region}</Meta>
            <Meta label="Members">{members.length}</Meta>
            <div className="mt-2 rounded-lg bg-secondary/60 px-2.5 py-2 text-[10px] leading-snug text-muted-foreground">
              Workspaces are separate organizations. Connections, automations, knowledge and contacts never cross between them.
            </div>
          </SectionCard>

          <SectionCard title="Applications" description="Switching changes every screen" icon={SettingsIcon}>
            <ul className="space-y-1.5">
              {applications.map((app) => (
                <li key={app.id}>
                  <button
                    type="button"
                    onClick={() => selectApplication(app.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                      app.id === application?.id ? "border-primary/40 bg-accent/60" : "border-border hover:bg-secondary/60"
                    )}
                    aria-pressed={app.id === application?.id}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-foreground">{app.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {automations.length} automations · {app.publishedVersion > 0 ? `live v${app.publishedVersion}` : "not published"}
                      </p>
                    </div>
                    {app.id === application?.id && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Security note" icon={Lock}>
            <p className="text-[10.5px] leading-relaxed text-muted-foreground">
              This prototype keeps everything in memory. Credentials are never entered into or stored by the browser — real secrets live on the server and are only ever displayed as a mask.
            </p>
          </SectionCard>
        </div>
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Invite a teammate</DialogTitle>
            <DialogDescription>Demo only — no email is sent.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="invite-email" className="text-[11px]">Email</Label>
              <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@business.example" className="h-9 text-[12px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px]">Role</Label>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger className="h-9 text-[11.5px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Editor">Editor — builds flows</SelectItem>
                  <SelectItem value="Technical implementer">Technical implementer — connections & secrets</SelectItem>
                  <SelectItem value="Agent">Agent — inbox only</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] leading-snug text-muted-foreground">
                {roleDefs.find((r) => r.role === role)?.plain}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button onClick={invite} disabled={!email.trim() || saving}>{saving ? "Saving…" : "Send demo invite"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}