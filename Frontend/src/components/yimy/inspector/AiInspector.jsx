import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, InspectorSection, BranchRows, Note } from "./Fields";

export default function AiInspector({ node, setConfig, setBranchTarget, ctx }) {
  const config = node.config || {};
  return <div className="space-y-4"><InspectorSection title="Agent instructions"><Field label="Goal"><Textarea value={config.goal || ""} onChange={(event) => setConfig({ goal: event.target.value })} rows={4}/></Field><Field label="Response tone"><Input value={config.tone || ""} onChange={(event) => setConfig({ tone: event.target.value })}/></Field><Field label="Knowledge collection"><Select value={config.knowledgeId || "none"} onValueChange={(value) => setConfig({ knowledgeId: value === "none" ? "" : value })}><SelectTrigger><SelectValue placeholder="Choose a collection"/></SelectTrigger><SelectContent><SelectItem value="none">No collection</SelectItem>{ctx.knowledge.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></Field><Field label="Fallback reply"><Textarea value={config.fallbackMessage || ""} onChange={(event) => setConfig({ fallbackMessage: event.target.value })} rows={3}/></Field></InspectorSection><Note>Answers are simulated from the selected local knowledge collection.</Note><InspectorSection title="Outcomes"><BranchRows branches={node.branches || []} nodes={ctx.nodes} setBranchTarget={setBranchTarget}/></InspectorSection></div>;
}
