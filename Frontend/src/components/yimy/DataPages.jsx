import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageSquare, Users, Workflow, Zap, Megaphone, Search, Plus } from 'lucide-react';
import { useYimy } from '@/lib/yimy/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function Page({ title, description, children }) {
  return <div className="mx-auto max-w-6xl space-y-6"><header><p className="text-xs font-semibold uppercase tracking-widest text-primary">YimyChat workspace</p><h1 className="mt-2 text-3xl font-semibold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{description}</p></header>{children}</div>;
}
function Stat({ label, value, icon: Icon }) {
  return <div className="rounded-xl border bg-card p-5"><div className="flex items-center justify-between text-sm text-muted-foreground"><span>{label}</span><Icon className="h-4 w-4" /></div><p className="mt-3 text-3xl font-semibold">{value}</p></div>;
}
export function HomePage() {
  const { automations, contacts, conversations, broadcasts, application } = useYimy();
  const live = automations.filter((item) => item.status === 'live').length;
  return <Page title={`Welcome to ${application?.name || 'YimyChat'}`} description="Your customer messaging workspace. All activity is local demo data saved in this browser.">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Automations" value={automations.length} icon={Workflow} /><Stat label="Live flows" value={live} icon={Zap} /><Stat label="Contacts" value={contacts.length} icon={Users} /><Stat label="Conversations" value={conversations.length} icon={MessageSquare} /></div>
    <section className="rounded-xl border bg-card p-5"><h2 className="font-semibold">Continue setup</h2><p className="mt-1 text-sm text-muted-foreground">Explore the sample laundry workspace and edit a flow.</p><div className="mt-4 flex flex-wrap gap-2"><Button asChild><Link to="/automations">Open automations <ArrowRight className="ml-2 h-4 w-4" /></Link></Button><Button variant="outline" asChild><Link to="/setup">Setup checklist</Link></Button><Button variant="outline" asChild><Link to="/broadcasts">{broadcasts.length} broadcasts</Link></Button></div></section>
    <section><h2 className="mb-3 text-lg font-semibold">Recent conversations</h2><div className="divide-y rounded-xl border bg-card">{conversations.slice(0, 4).map((conversation) => { const contact = contacts.find((item) => item.id === conversation.contactId); const last = conversation.messages.at(-1); return <Link key={conversation.id} to={`/inbox?conversation=${conversation.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-muted/40"><div><p className="font-medium">{contact?.name || 'Customer'}</p><p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{last?.text}</p></div><span className="text-xs capitalize text-muted-foreground">{conversation.state.replace('_', ' ')}</span></Link>; })}</div></section>
  </Page>;
}
export function ContactsPage() {
  const { contacts, updateContact } = useYimy(); const [query, setQuery] = useState('');
  const filtered = contacts.filter((person) => `${person.name} ${person.wa_identity || ''} ${(person.tags || []).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <Page title="Contacts" description={`${contacts.length} sample customer profiles. Updates are stored locally.`}><div className="relative max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search contacts" value={query} onChange={(e) => setQuery(e.target.value)} /></div><div className="overflow-hidden rounded-xl border bg-card"><div className="grid grid-cols-[1fr_auto] gap-4 border-b p-4 text-xs font-semibold uppercase text-muted-foreground"><span>Contact</span><span>Last seen</span></div>{filtered.map((person) => <div key={person.id} className="grid grid-cols-[1fr_auto] items-center gap-4 border-b p-4 last:border-0"><div><p className="font-medium">{person.name}</p><p className="text-sm text-muted-foreground">{person.wa_identity || person.web_identity || 'No channel'} · {(person.tags || []).join(', ')}</p></div><div className="text-right text-xs text-muted-foreground">{person.lastSeen?.slice(0, 10)}<div><button className="mt-1 text-primary" onClick={() => updateContact(person.id, { tags: [...(person.tags || []), 'reviewed'] })}>Mark reviewed</button></div></div></div>)}</div></Page>;
}
export function BroadcastsPage() {
  const { broadcasts } = useYimy();
  return <Page title="Broadcasts" description="Draft campaign previews; this workspace never sends messages."><div className="grid gap-3 md:grid-cols-2">{broadcasts.map((item) => <article key={item.id} className="rounded-xl border bg-card p-5"><div className="flex justify-between gap-3"><h2 className="font-semibold">{item.name}</h2><span className="h-fit rounded-full bg-secondary px-2 py-1 text-xs capitalize">{item.status.replace('_', ' ')}</span></div><p className="mt-2 text-sm text-muted-foreground">{item.audience}</p><p className="mt-3 text-xs">{item.template} · {item.schedule}</p><p className="mt-4 text-xs text-muted-foreground">Consent: {item.consent.optedIn} opted in, {item.consent.optedOut} opted out</p></article>)}</div></Page>;
}
export function BusinessActionsPage() {
  const { actions } = useYimy();
  return <Page title="Business Actions" description="Mock API operations used by automation flows. Calls are simulated."><div className="grid gap-3 md:grid-cols-2">{actions.map((action) => <article key={action.id} className="rounded-xl border bg-card p-5"><div className="flex items-start justify-between"><div><h2 className="font-mono font-semibold">{action.key}</h2><p className="mt-1 text-sm text-muted-foreground">{action.name}</p></div><span className="rounded-full bg-secondary px-2 py-1 text-xs">{action.status}</span></div><p className="mt-4 text-xs text-muted-foreground">{action.method} {action.path || action.url || 'Mock endpoint'} · {action.timeoutSeconds}s timeout</p></article>)}</div></Page>;
}
export function SetupPage() {
  const { connections, actions, knowledge, teams } = useYimy(); const checks = [{ label: 'Connect a messaging channel', done: connections.some((item) => item.status === 'connected'), to: '/channels' }, { label: 'Configure business actions', done: actions.some((item) => item.status === 'configured'), to: '/actions' }, { label: 'Add approved knowledge', done: knowledge.some((item) => item.sources?.some((source) => source.status === 'ready')), to: '/knowledge' }, { label: 'Enable a team inbox', done: teams.some((item) => item.inboxEnabled), to: '/settings' }];
  return <Page title="Setup checklist" description="Connect the pieces your customer flows need."><div className="divide-y rounded-xl border bg-card">{checks.map((item) => <Link key={item.label} to={item.to} className="flex items-center justify-between p-5 hover:bg-muted/40"><span className="flex items-center gap-3"><span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${item.done ? 'bg-emerald-100 text-emerald-800' : 'bg-secondary'}`}>{item.done ? '✓' : '•'}</span>{item.label}</span><span className="text-xs text-primary">{item.done ? 'Ready' : 'Review'} <ArrowRight className="ml-1 inline h-3 w-3" /></span></Link>)}</div></Page>;
}
