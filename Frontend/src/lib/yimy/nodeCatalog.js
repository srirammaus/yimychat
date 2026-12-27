import {
  Webhook,
  MessageSquare,
  ListChecks,
  MessageCircleQuestion,
  GitBranch,
  Timer,
  Zap,
  Sparkles,
  UserRoundCheck,
  PlayCircle,
  Flag,
} from "lucide-react";
import { DEFAULT_REPLY_MINUTES } from "./replyHandling";

export const NODE_TYPES = {
  fork: { label: "Parallel / Fork", icon: GitBranch, description: "Run 2 to 4 independent lookups and join their results.", requires: [] },
  join: { label: "Join / Merge", icon: GitBranch, description: "Wait for all lanes and route the outcome.", requires: [] },
  background: { label: "Background Action", icon: Zap, description: "Queue a task and continue without waiting.", requires: ["action"] },
  trigger: {
    label: "Trigger",
    icon: Webhook,
    description: "Starts the automation when a customer messages.",
    requires: [],
  },
  message: {
    label: "Send message",
    icon: MessageSquare,
    description: "Send text, media or supported rich content.",
    requires: ["channel"],
  },
  choices: {
    label: "Offer choices",
    icon: ListChecks,
    description: "Give buttons or a list and branch on the tap.",
    requires: ["channel"],
  },
  ask: {
    label: "Ask for information",
    icon: MessageCircleQuestion,
    description: "Collect an answer and save it to a field.",
    requires: ["channel"],
  },
  condition: {
    label: "Condition",
    icon: GitBranch,
    description: "Branch on a tag, field, variable or action result.",
    requires: [],
  },
  delay: {
    label: "Delay / wait",
    icon: Timer,
    description: "Pause before the next step.",
    requires: [],
  },
  action: {
    label: "Business Action",
    icon: Zap,
    description: "Call a named operation configured in Business Actions.",
    requires: ["action"],
  },
  ai: {
    label: "AI Agent step",
    icon: Sparkles,
    description: "Answer with approved knowledge. Optional.",
    requires: ["knowledge"],
  },
  handoff: {
    label: "Human handoff",
    icon: UserRoundCheck,
    description: "Assign the conversation and pause automation. Optional.",
    requires: ["inbox"],
  },
  startAutomation: {
    label: "Start another automation",
    icon: PlayCircle,
    description: "Hand the conversation to another flow.",
    requires: [],
  },
  end: {
    label: "End / close",
    icon: Flag,
    description: "Finish the run and close the conversation.",
    requires: [],
  },
};

export const NODE_TONES = {
  ...Object.fromEntries(["fork", "join", "background"].map(key => [key, {
    iconWrap: "bg-cyan-50 text-cyan-700", chip: "bg-cyan-50 text-cyan-700", border: "border-cyan-200"
  }])) ,
  trigger: { iconWrap: "bg-indigo-50 text-indigo-600", chip: "bg-indigo-50 text-indigo-700", border: "border-indigo-200" },
  message: { iconWrap: "bg-teal-50 text-teal-700", chip: "bg-teal-50 text-teal-700", border: "border-teal-200" },
  choices: { iconWrap: "bg-sky-50 text-sky-700", chip: "bg-sky-50 text-sky-700", border: "border-sky-200" },
  ask: { iconWrap: "bg-violet-50 text-violet-700", chip: "bg-violet-50 text-violet-700", border: "border-violet-200" },
  condition: { iconWrap: "bg-amber-50 text-amber-700", chip: "bg-amber-50 text-amber-800", border: "border-amber-200" },
  delay: { iconWrap: "bg-slate-100 text-slate-600", chip: "bg-slate-100 text-slate-700", border: "border-slate-200" },
  action: { iconWrap: "bg-emerald-50 text-emerald-700", chip: "bg-emerald-50 text-emerald-700", border: "border-emerald-200" },
  ai: { iconWrap: "bg-purple-50 text-purple-700", chip: "bg-purple-50 text-purple-700", border: "border-purple-200" },
  handoff: { iconWrap: "bg-rose-50 text-rose-700", chip: "bg-rose-50 text-rose-700", border: "border-rose-200" },
  startAutomation: { iconWrap: "bg-cyan-50 text-cyan-700", chip: "bg-cyan-50 text-cyan-700", border: "border-cyan-200" },
  end: { iconWrap: "bg-slate-100 text-slate-500", chip: "bg-slate-100 text-slate-600", border: "border-slate-200" },
};

export const BRANCH_TONES = {
  success: { color: "#059669", chip: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  valid: { color: "#059669", chip: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  assigned: { color: "#059669", chip: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  true: { color: "#059669", chip: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  match: { color: "#4f46e5", chip: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  option: { color: "#0284c7", chip: "bg-sky-50 text-sky-800 border-sky-200" },
  business_error: { color: "#d97706", chip: "bg-amber-50 text-amber-900 border-amber-200" },
  invalid: { color: "#d97706", chip: "bg-amber-50 text-amber-900 border-amber-200" },
  retry_limit: { color: "#c2410c", chip: "bg-orange-50 text-orange-800 border-orange-200" },
  unavailable: { color: "#d97706", chip: "bg-amber-50 text-amber-900 border-amber-200" },
  fallback: { color: "#7c3aed", chip: "bg-purple-50 text-purple-800 border-purple-200" },
  technical_error: { color: "#dc2626", chip: "bg-rose-50 text-rose-800 border-rose-200" },
  false: { color: "#dc2626", chip: "bg-rose-50 text-rose-800 border-rose-200" },
  timeout: { color: "#94a3b8", chip: "bg-slate-100 text-slate-700 border-slate-200" },
  default: { color: "#94a3b8", chip: "bg-slate-100 text-slate-700 border-slate-200" },
  next: { color: "#94a3b8", chip: "bg-slate-100 text-slate-700 border-slate-200" },
  continue: { color: "#94a3b8", chip: "bg-slate-100 text-slate-700 border-slate-200" },
};

export const CONTENT_TYPES = [
  { key: "text", label: "Text" },
  { key: "image", label: "Image" },
  { key: "document", label: "Document" },
  { key: "contact", label: "Contact card" },
  { key: "poll", label: "Poll" },
  { key: "buttons", label: "Buttons" },
  { key: "list", label: "List" },
  { key: "location", label: "Location" },
  { key: "video", label: "Video" },
  { key: "audio", label: "Audio" },
  { key: "mixed_buttons", label: "Media + buttons" },
  { key: "carousel", label: "Carousel" },
];

export const REQUIREMENT_LABELS = {
  channel: "Needs a WhatsApp connection",
  action: "Needs a configured Business Action",
  knowledge: "Needs a Knowledge collection",
  inbox: "Needs an enabled team inbox",
};

const uid = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 7)}${Date.now().toString(36).slice(-3)}`;

export function createNode(type, options = {}) {
  const id = uid("n");
  const base = { id, type, title: NODE_TYPES[type].label, branches: [], config: {} };
  const actionKey = options.actionKey || "get_pickup_slots";

  switch (type) {
    case "fork":
    case "join":
      return base;
    case "background":
      return { ...base, branches: [{ key: "next", label: "Next", to: null }] };
    case "trigger":
      return {
        ...base,
        title: "A customer sends a message",
        config: {
          enabled: true,
          priority: 1,
          connectionId: options.connectionId || "",
          match: "contains",
          keywords: ["hi"],
          aiIntent: false,
          defaultReply: false,
        },
        branches: [
          { key: "match", label: "Keyword matched", to: null },
          { key: "default", label: "No match", to: null },
        ],
      };
    case "message":
      return {
        ...base,
        title: "New message",
        config: {
          blocks: [
            {
              id: uid("b"),
              kind: "text",
              text: "Hi {{first_name}} — write your message here.",
            },
          ],
        },
        branches: [{ key: "next", label: "Then", to: null }],
      };
    case "choices":
      return {
        ...base,
        title: "New choices",
        config: {
          question: "What would you like to do?",
          saveTo: "menu_selection",
          timeoutMinutes: DEFAULT_REPLY_MINUTES,
          numberedFallback: true,
          options: [
            { id: uid("opt"), label: "Option A", to: null },
            { id: uid("opt"), label: "Option B", to: null },
          ],
        },
        branches: [{ key: "timeout", label: "No reply in 30 min", to: null }],
      };
    case "ask":
      return {
        ...base,
        title: "Ask a question",
        config: {
          question: "Could you share a few details?",
          answerType: "text",
          saveTo: "flow_variable",
          validation: { rule: "none", value: "", hint: "" },
          retryMessage: "Sorry, that didn't look right. Please try again.",
          timeoutMinutes: DEFAULT_REPLY_MINUTES,
        },
        branches: [
          { key: "valid", label: "Reply received", to: null },
          { key: "timeout", label: "No reply in 30 min", to: null },
        ],
      };
    case "condition":
      return {
        ...base,
        title: "Check a condition",
        config: { matchAll: true, rules: [{ field: "contact.tag", operator: "contains", value: "" }] },
        branches: [
          { key: "true", label: "Yes", to: null },
          { key: "false", label: "No", to: null },
        ],
      };
    case "delay":
      return {
        ...base,
        title: "Wait before next step",
        config: { amount: 15, unit: "minutes" },
        branches: [{ key: "continue", label: "After the wait", to: null }],
      };
    case "action":
      return {
        ...base,
        title: "Business Action",
        config: { actionKey, timeoutSeconds: 8, inputMap: [], saveTo: "action_result" },
        branches: [
          { key: "success", label: "Success", to: null },
          { key: "business_error", label: "Business error", to: null },
          { key: "technical_error", label: "Timeout / technical error", to: null },
        ],
      };
    case "ai":
      return {
        ...base,
        title: "AI Agent step",
        config: {
          goal: "Answer the customer's question using approved knowledge.",
          knowledgeId: options.knowledgeId || "",
          tone: "Friendly and brief",
          tools: [],
          fallbackMessage: "I can't confirm that — connecting the team.",
        },
        branches: [
          { key: "success", label: "Answered", to: null },
          { key: "fallback", label: "Couldn't answer", to: null },
        ],
      };
    case "handoff":
      return {
        ...base,
        title: "Talk to a person",
        config: {
          teamId: options.teamId || "",
          mode: "next_available",
          pauseAutomation: true,
          onResolution: "resume",
        },
        branches: [
          { key: "assigned", label: "Agent available", to: null },
          { key: "unavailable", label: "Nobody available", to: null },
        ],
      };
    case "startAutomation":
      return {
        ...base,
        title: "Start another automation",
        config: { automationId: options.automationId || "" },
        branches: [{ key: "next", label: "Then", to: null }],
      };
    case "end":
      return { ...base, title: "End run", config: { outcome: "Closed" }, branches: [] };
    default:
      return base;
  }
}

export function nodeSummary(node) {
  const c = node.config || {};
  switch (node.type) {
    case "fork": return node.branches.length + " parallel lookups";
    case "join": return "Wait for all results";
    case "background": return "Continue immediately after queuing " + c.actionKey;
    case "trigger":
      return (c.keywords || []).slice(0, 3).join(", ") || "No phrases yet";
    case "message":
      return c.blocks?.[0]?.text || "No content yet";
    case "choices":
      return c.question || "No question yet";
    case "ask":
      return c.question || "No question yet";
    case "condition":
      return (c.rules || []).map(r => {
        const values = r.values ?? [r.value];
        const join = r.valueMode === "all" && r.operator !== "not_equals" ? " and " : " or ";
        return [r.field, r.operator.replaceAll("_", " "), r.operator !== "is_set" && values.join(join),
          r.operator !== "is_set" && r.typos > 0 && `(~${r.typos})`].filter(Boolean).join(" ");
      }).join(c.matchAll === false ? " or " : " and ") || "No rules yet";
    case "delay":
      return `Wait ${c.amount} ${c.unit}`;
    case "action":
      return c.actionKey || "No action selected";
    case "ai":
      return c.goal || "No goal yet";
    case "handoff":
      return `Team handoff · pause automation`;
    case "startAutomation":
      return "Runs a second automation";
    case "end":
      return c.outcome || "Closed";
    default:
      return "";
  }
}
