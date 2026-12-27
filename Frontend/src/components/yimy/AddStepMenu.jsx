import { useEffect, useRef } from "react";
import { demo } from "@/lib/yimy/apiClient";
import { Plus } from "lucide-react";
import { NODE_TYPES } from "@/lib/yimy/nodeCatalog";

export default function AddStepMenu({ onAdd, contextLabel, disabled, connection, outputs = [], actions = [] }) {
  const menu = useRef(null);
  useEffect(() => {
    const element = menu.current;
    function dismiss(event) {
      if (element.open && !element.contains(event.target)) element.open = false;
    }
    function escape(event) {
      if (element.open && event.key === "Escape") {
        element.open = false;
        element.querySelector("summary").focus();
      }
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const options = Object.entries(NODE_TYPES).filter(([type]) =>
    !["trigger", "join"].includes(type) && (demo ? !["fork","background"].includes(type) :
      connection?.steps?.includes(type) && (type !== "fork" || actions.some(a => a.readOnly))
      && (type !== "action" || actions.length) && (type !== "background" || actions.some(a => a.readOnly || a.idempotent))));
  return <details ref={menu} className="relative">
    <summary className={`flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-secondary ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      <Plus className="h-3.5 w-3.5"/>Add step
    </summary>
    <div className="absolute left-0 top-10 z-50 max-h-[70vh] w-72 overflow-y-auto rounded-xl border bg-card p-2 shadow-xl">
      <p className="px-2 py-1 text-[10px] text-muted-foreground">Branching from {contextLabel || "selected step"}</p>
      {!demo && outputs.length > 1 && <label className="block p-2 text-xs">Branch to extend
        <select key={outputs.map(o => o.key + o.to).join()} className="mt-1 block w-full rounded border bg-card p-2"
          defaultValue={(outputs.find(o => !o.to) || outputs[0]).key}>
          {outputs.map(o => <option key={o.key} value={o.key}>{o.label}{o.to ? " (insert before next step)" : ""}</option>)}
        </select>
      </label>}
      {!demo && !actions.length && <p className="p-2 text-xs text-muted-foreground">Enable demo actions or load registered actions in Business Actions to add parallel steps.</p>}
      {!options.length && <p className="p-2 text-xs">Check the selected connection.</p>}
      {options.map(([type, item]) => <button key={type} type="button" onClick={event => {
        event.currentTarget.closest("details").open = false;
        onAdd(type, undefined, menu.current.querySelector("select")?.value);
      }} className="flex w-full gap-3 rounded-lg px-2 py-2 text-left hover:bg-secondary">
        <item.icon className="mt-0.5 h-4 w-4 text-primary"/>
        <span><span className="block text-xs font-medium">{!demo && type === "message" ? "Send message" : item.label}</span>
          <span className="mt-0.5 block text-[10px] text-muted-foreground">
            {type === "choices" && connection?.choices === "fallback"
              ? "Send numbered options and branch on the reply."
              : type === "message" && !demo ? "Send a text message." : item.description}
          </span>
        </span>
      </button>)}
    </div>
  </details>;
}

