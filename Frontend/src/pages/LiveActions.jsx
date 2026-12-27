import { useState } from "react";
import { Link } from "react-router-dom";
import { FlaskConical, Plug, ArrowLeft, Search, PencilLine } from "lucide-react";
import { useYimy } from "../lib/yimy/store";
import { useAuth } from "../lib/AuthContext";

const button = "rounded-xl border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const primary = "rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
const muted = "text-sm text-muted-foreground";

function ActionList({ items, manage, busy, disable }) {
  return <ul className="divide-y">
    {items.map(item => {
      const Icon = item.readOnly ? Search : PencilLine;
      return <li key={item.key} className="flex flex-wrap items-center gap-3 py-4">
        <Icon size={17} className="text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="break-words font-medium">{item.fixture ? item.name.replace(/^Demo - /, "") : item.name}</p>
          {manage && <div className="mt-1 break-words text-xs text-muted-foreground">
            <p>Inputs &middot; {item.inputs.join(", ") || "None"}</p>
            <p>Outputs &middot; {Object.keys(item.outputs).join(", ") || "None"}</p>
          </div>}
        </div>
        <span className="rounded-full bg-secondary px-3 py-1 text-xs">{item.readOnly ? "Lookup" : "Write"}</span>
        {manage && <button className={button} disabled={busy} aria-label={"Disable " + item.name}
          onClick={() => disable(item)}>Disable</button>}
      </li>;
    })}
  </ul>;
}

export default function LiveActions() {
  const { application, actions, updateActions } = useYimy();
  return <Catalog key={application.id} {...{application, actions, updateActions}} />;
}

function Catalog({ application, actions, updateActions }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const demos = actions.filter(a => a.fixture);
  const registered = actions.filter(a => !a.fixture);

  async function change(operation, kind, item) {
    const demo = kind === "fixtures";
    if (operation === "disable" && !window.confirm(
      "Disable " + (demo ? "all demo actions" : item.name) + " for " + application.name + "? Execution history will be kept."
    )) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const list = await updateActions(operation, kind, item?.key);
      if (operation === "disable") setNotice(demo ? "Demo actions disabled." : item.name + " disabled.");
      else if (demo) setNotice("Demo actions enabled.");
      else {
        const count = list.filter(a => !a.fixture).length;
        setNotice(count ? "Registered actions loaded." : "No approved services are configured for this application.");
        setManage(count > 0);
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-4xl space-y-5 pb-10">
    <Link to="/automations" className="inline-flex items-center gap-2 text-sm text-primary"><ArrowLeft size={15}/>Automations</Link>
    <header>
      <h1 className="text-2xl font-semibold">Business Actions</h1>
      <p className={muted + " mt-1"}>Choose which actions are available in the automation builder for {application.name}.</p>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    <section className="rounded-2xl border bg-card px-5 pt-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div><h2 className="flex items-center gap-2 font-semibold"><FlaskConical size={18}/>Demo actions ({demos.length})</h2>
          <p className={muted + " mt-1"}>Practice with sample data. No external services are called.</p></div>
        <button disabled={busy} className={demos.length ? button : primary}
          onClick={() => change(demos.length ? "disable" : "enable", "fixtures")}>
          {demos.length ? "Disable demo actions" : "Enable demo actions"}</button>
      </div>
      <ActionList items={demos}/>
    </section>
    <section className="rounded-2xl border bg-card px-5 pt-5 shadow-sm">
      <h2 className="flex items-center gap-2 font-semibold"><Plug size={18}/>Registered actions ({registered.length})</h2>
      {user?.is_platform_admin && <Link className="text-sm font-medium text-primary hover:underline" to="/platform/action-registry">Register an API in Action Registry &rarr;</Link>}
      <p className={muted + " mt-1"}>Loading enables all server-approved services for this application, including previously disabled actions.</p>
      <div className="flex flex-wrap gap-2 py-4">
        <button disabled={busy} className={primary} onClick={() => change("enable","registered")}>Load registered actions</button>
        <button disabled={busy || !registered.length} className={button} aria-pressed={manage && !!registered.length}
          onClick={() => setManage(!manage)}>{manage && registered.length ? "Done" : "Manage registered actions"}</button>
      </div>
      <ActionList items={registered} busy={busy} manage={manage} disable={item => change("disable","registered",item)}/>
    </section>
  </main>;
}
