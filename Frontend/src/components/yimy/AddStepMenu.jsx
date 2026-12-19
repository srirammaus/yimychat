import { demo } from "@/lib/yimy/apiClient";
import { Plus } from "lucide-react";
import { NODE_TYPES } from "@/lib/yimy/nodeCatalog";

export default function AddStepMenu({ onAdd, contextLabel, disabled, connection }) {
  const options = Object.entries(NODE_TYPES).filter(([type]) =>
    type !== "trigger" && (demo || connection?.steps?.includes(type)));
  return <details className="relative">
    <summary className={`flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-secondary ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      <Plus className="h-3.5 w-3.5"/>Add step
    </summary>
    <div className="absolute left-0 top-10 z-50 max-h-[70vh] w-72 overflow-y-auto rounded-xl border bg-card p-2 shadow-xl">
      <p className="px-2 py-1 text-[10px] text-muted-foreground">Branching from {contextLabel || "selected step"}</p>
      {!options.length && <p className="p-2 text-xs">Check the selected connection.</p>}
      {options.map(([type, item]) => <button key={type} type="button" onClick={event => {
        event.currentTarget.closest("details").open = false;
        onAdd(type);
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

