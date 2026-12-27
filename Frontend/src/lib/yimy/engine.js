// Journey simulator used by the builder preview and the test lab.
// It walks the same nodes the canvas shows and produces chat messages plus a
// plain-language trace. Every external result is simulated and labelled.
import { localChoice } from "./choiceRecognition.js";

const uid = () => `sm_${Math.random().toString(36).slice(2, 9)}`;
const clone = (value) => JSON.parse(JSON.stringify(value));
const nowIso = () => new Date().toISOString();

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function parseFriendlyDate(text) {
  const value = (text || "").toLowerCase().trim();
  const date = new Date();
  if (!value) return null;
  if (value.includes("today")) return date;
  if (value.includes("tomorrow")) {
    date.setDate(date.getDate() + 1);
    return date;
  }
  const dayIndex = WEEKDAYS.findIndex((d) => value.includes(d));
  if (dayIndex >= 0) {
    const diff = (dayIndex - date.getDay() + 7) % 7 || 7;
    date.setDate(date.getDate() + diff);
    return date;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function validateAnswer(config, text) {
  const value = (text || "").trim();
  if (!value) return false;
  const rule = config.validation?.rule || "none";
  if (config.answerType === "number" && !/^\d+$/.test(value)) return false;
  if (config.answerType === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return false;
  if (config.answerType === "date") {
    const date = parseFriendlyDate(value);
    if (!date) return false;
    if (rule === "date_future") {
      const days = Number(config.validation?.value || 14);
      const diff = (date.getTime() - Date.now()) / 86400000;
      if (diff < -1 || diff > days + 1) return false;
    }
    return true;
  }
  if (rule === "min_length") return value.length >= Number(config.validation?.value || 3);
  if (rule === "exact_length") return value.length === Number(config.validation?.value || 4);
  if (rule === "pattern") {
    try {
      return new RegExp(config.validation?.value || ".*", "i").test(value);
    } catch {
      return true;
    }
  }
  return true;
}

export function renderTemplate(text, vars = {}, ctx = {}) {
  return (text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, token) => {
    if (vars[token] !== undefined && vars[token] !== null && vars[token] !== "") return String(vars[token]);
    if (token.startsWith("contact.")) {
      const key = token.slice(8);
      if (key === "first_name") return ctx.contact?.name?.split(" ")[0] || "there";
      if (key === "full_name" || key === "name") return ctx.contact?.name || "there";
      return ctx.contact?.fields?.[key] || ctx.contact?.[key] || match;
    }
    return match;
  });
}

export function matchKeywords(mode, keywords, text) {
  const value = (text || "").toLowerCase().trim();
  if (mode === "event") return true;
  return (keywords || []).filter(Boolean).some((keyword) => {
    const term = keyword.toLowerCase().trim();
    if (!term) return false;
    if (mode === "equals") return value === term;
    if (mode === "starts_with") return value.startsWith(term);
    if (mode === "whole_word") return new RegExp(`(^|\\W)${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\W|$)`, "i").test(value);
    return value.includes(term);
  });
}

function push(sim, message) {
  sim.messages.push({ id: uid(), at: nowIso(), ...message });
}

function trace(sim, title, text, tone = "neutral") {
  sim.trace.push({ id: uid(), title, text, tone });
}

function branchTo(node, key) {
  const branch = (node.branches || []).find((b) => b.key === key);
  return branch?.to || null;
}

function setVar(sim, path, value) {
  if (!path) return;
  sim.variables[path] = value;
}

function resolveField(field, sim, ctx) {
  if (!field) return "";
  if (field.startsWith("contact.")) {
    const key = field.slice(8);
    if (sim.variables[field] !== undefined) return sim.variables[field];
    if (key === "first_name") return ctx.contact?.name?.split(" ")[0] || "";
    return ctx.contact?.fields?.[key] ?? ctx.contact?.[key] ?? "";
  }
  if (field.startsWith("flow.")) return sim.variables[field.slice(5)] ?? sim.variables[field] ?? "";
  return sim.variables[field] ?? "";
}

// Rolling edit distance, with a free starting offset for substring matches.
function fuzzyMatch(actual, expected, op, limit) {
  if (!actual || !expected) return actual === expected;
  const target = Array.from(expected);
  limit = Math.min(limit, target.length - 1);
  let row = Array.from({ length: target.length + 1 }, (_, i) => i);
  let index = 0;
  for (const char of actual) {
    index++;
    if (op === "starts_with" && index > target.length + limit) break;
    const next = [op === "contains" ? 0 : index];
    for (let j = 1; j <= target.length; j++) {
      next.push(Math.min(row[j] + 1, next[j-1] + 1, row[j-1] + Number(char !== target[j-1])));
    }
    row = next;
    if (op !== "equals" && row.at(-1) <= limit) return true;
  }
  return row.at(-1) <= limit;
}

export function evaluateCondition(node, sim, ctx) {
  const rules = node.config.rules || [];
  const results = rules.map(rule => {
    const left = String(resolveField(rule.field, sim, ctx) ?? "").toLowerCase();
    const op = rule.operator === "not_equals" ? "equals" : rule.operator;
    if (op === "exists" || op === "is_set") return Boolean(left);
    if (op === "is_true") return ["true", "yes", "granted", "1"].includes(left);
    if (op === "is_false") return ["false", "no", "revoked", "0"].includes(left);
    const hit = value => {
      const right = String(value).toLowerCase();
      const exact = op === "contains" ? left.includes(right) :
        op === "starts_with" ? left.startsWith(right) : left === right;
      return exact || (rule.typos > 0 && fuzzyMatch(left, right, op, rule.typos));
    };
    const targets = rule.values ?? [rule.value ?? ""];
    if (rule.operator === "not_equals") return !targets.some(hit);
    return rule.valueMode === "all" ? targets.every(hit) : targets.some(hit);
  });
  if (!rules.length) return false;
  return node.config.matchAll !== false ? results.every(Boolean) : results.some(Boolean);
}

function summarizeResult(result) {
  if (!result || typeof result !== "object") return "no fields returned";
  return Object.entries(result)
    .slice(0, 2)
    .map(([key, value]) => `${key}: ${value}`)
    .join(" · ");
}

function handleNode(node, sim, automation, byId, ctx) {
  const cfg = node.config || {};

  switch (node.type) {
    case "message": {
      const blocks = cfg.blocks || [];
      if (!blocks.length) {
        push(sim, { from: "system", text: "This message step has no content.", muted: true });
        return { ended: true };
      }
      blocks.forEach((block) => {
        const supported = ctx.capability?.supported?.[block.kind] !== false;
        if (block.kind === "text") {
          push(sim, { from: "automation", node: node.title, text: renderTemplate(block.text, sim.variables, ctx) });
        } else if (!supported) {
          push(sim, {
            from: "system",
            text: `${block.kind.replace("_", " ")} is not supported on ${ctx.capability?.label || "this channel"}. The configured text fallback is sent instead.`,
            muted: true,
          });
          if (block.text) push(sim, { from: "automation", node: node.title, text: renderTemplate(block.text, sim.variables, ctx) });
        } else {
          const icon = { image: "🖼️ Image", document: "📄 Document", video: "🎬 Video", audio: "🔊 Audio", location: "📍 Location", contact: "👤 Contact", poll: "📊 Poll", buttons: "Buttons", list: "List", mixed_buttons: "Media + buttons", carousel: "Carousel" }[block.kind] || block.kind;
          push(sim, {
            from: "automation",
            node: node.title,
            text: `${icon}${block.text ? ` — ${renderTemplate(block.text, sim.variables, ctx)}` : ""} (demo content)`,
          });
        }
      });
      trace(sim, node.title, `Sent ${blocks.length} content block${blocks.length === 1 ? "" : "s"} on ${ctx.capability?.label || "the channel"}.`);
      return { next: branchTo(node, "next") };
    }

    case "choices": {
      const supportsButtons = ctx.capability?.supported?.buttons !== false;
      const options = (cfg.options || []).map((opt, index) => ({
        id: opt.id,
        label: renderTemplate(opt.label, sim.variables, ctx),
        aliases: opt.aliases,
        to: opt.to,
        number: index + 1,
      }));
      push(sim, {
        from: "automation",
        node: node.title,
        text: renderTemplate(cfg.question, sim.variables, ctx),
        options,
        numbered: !supportsButtons || cfg.numberedFallback,
        fallback: !supportsButtons,
      });
      trace(
        sim,
        node.title,
        supportsButtons
          ? `Waiting for a choice. Each option keeps a stable internal ID (${options.map((o) => o.id).join(", ")}) so an old tap still maps to the right branch.`
          : `This channel has no interactive buttons, so the same options are sent as a numbered list. A reply of “1”, “2” maps to the same option IDs.`,
        "sky"
      );
      return { awaiting: { type: "choice", nodeId: node.id, options, saveTo: cfg.saveTo } };
    }

    case "ask": {
      push(sim, { from: "automation", node: node.title, text: renderTemplate(cfg.question, sim.variables, ctx) });
      trace(sim, node.title, `Waiting for a ${cfg.answerType || "text"} answer. The reply is saved to ${cfg.saveTo || "a flow variable"}.`, "violet");
      return { awaiting: { type: "input", nodeId: node.id, config: cfg } };
    }

    case "condition": {
      const matched = evaluateCondition(node, sim, ctx);
      trace(sim, node.title, `Condition evaluated to ${matched ? "yes" : "no"} using ${cfg.rules?.length || 0} rule${(cfg.rules?.length || 0) === 1 ? "" : "s"}.`, matched ? "green" : "amber");
      return { next: branchTo(node, matched ? "true" : "false") };
    }

    case "delay": {
      push(sim, { from: "system", text: `Waits ${cfg.amount} ${cfg.unit} before the next step (simulated instantly).`, muted: true });
      trace(sim, node.title, `A real run would pause for ${cfg.amount} ${cfg.unit}.`, "neutral");
      return { next: branchTo(node, "continue") };
    }

    case "action": {
      const action = (ctx.actions || []).find((a) => a.key === cfg.actionKey);
      if (!action) {
        push(sim, { from: "system", text: "This step points to a business action that no longer exists.", muted: true });
        return { ended: true };
      }
      const outcome = ctx.actionResults?.[action.key] || "success";
      if (outcome === "success") {
        const result = action.mock?.success || {};
        Object.entries(result).forEach(([key, value]) => setVar(sim, key, value));
        if (cfg.saveTo) sim.variables[cfg.saveTo] = result;
        push(sim, { from: "action", node: node.title, text: `${action.name} (${action.key}) → ${summarizeResult(result)} · demo response` });
        trace(sim, node.title, `Called the named action “${action.key}”. This is a simulated response from ${action.system}; no request left the browser.`, "green");
        return { next: branchTo(node, "success") };
      }
      if (outcome === "business_error") {
        push(sim, { from: "action", node: node.title, text: `${action.name} → business error: ${action.mock?.business_error || "not found"} · demo` });
        trace(sim, node.title, "The business system answered with an error (simulated). The flow follows its business-error branch.", "amber");
        return { next: branchTo(node, "business_error") };
      }
      push(sim, { from: "action", node: node.title, text: `${action.name} → no response after ${cfg.timeoutSeconds || 8}s · demo timeout` });
      trace(sim, node.title, "The action timed out (simulated). The flow follows its technical-error branch.", "red");
      return { next: branchTo(node, "technical_error") };
    }

    case "ai": {
      const knowledge = ctx.knowledge;
      const answered = knowledge && ctx.aiOutcome !== "no_answer";
      if (answered) {
        push(sim, { from: "ai", node: node.title, text: knowledge.answer, citation: knowledge.citation });
        trace(sim, node.title, `Mock AI answer drafted from “${knowledge.name}”. No model call was made; live order or booking status always comes from a business action.`, "purple");
        return { next: branchTo(node, "success") };
      }
      push(sim, { from: "ai", node: node.title, text: cfg.fallbackMessage || "I can't confirm that from the approved guides.", citation: null, fallback: true });
      trace(sim, node.title, "The knowledge sources didn't contain an answer (simulated), so the flow follows its fallback branch.", "amber");
      return { next: branchTo(node, "fallback") };
    }

    case "handoff": {
      const team = ctx.inboxTeam;
      if (team) {
        const agent = team.members?.[0]?.name || "next available agent";
        push(sim, {
          from: "system",
          text: `Handoff → assigned to ${team.name} · ${agent}. ${cfg.pauseAutomation ? "Automation paused." : "Automation stayed on."} (demo)`,
          handoff: true,
        });
        sim.handoff = { team: team.name, agent, paused: cfg.pauseAutomation };
        trace(sim, node.title, `Conversation marked open, assigned to ${team.name}, automation ${cfg.pauseAutomation ? "paused" : "left running"}. After resolution the demo policy is: ${cfg.onResolution}.`, "rose");
        return { next: branchTo(node, "assigned") };
      }
      push(sim, { from: "system", text: "No staffed inbox is available right now, so the automated fallback runs. (demo)", muted: true });
      trace(sim, node.title, "No team inbox is enabled for this application. The flow follows its offline fallback instead of leaving the customer waiting.", "amber");
      return { next: branchTo(node, "unavailable") };
    }

    case "startAutomation": {
      const other = (ctx.automations || []).find((a) => a.id === cfg.automationId);
      push(sim, { from: "system", text: `Starts “${other?.name || "another automation"}” (demo).`, muted: true });
      return { next: branchTo(node, "next") };
    }

    case "end": {
      push(sim, { from: "system", text: `Run finished — ${cfg.outcome || "closed"}.`, muted: true });
      trace(sim, node.title, "The run ends here. Conversation state is saved; nothing is sent to the customer.", "neutral");
      return { ended: true };
    }

    default:
      return { ended: true };
  }
}

export function advance(current, automation) {
  const sim = clone(current);
  const byId = new Map((automation.nodes || []).map((n) => [n.id, n]));
  let guard = 0;
  while (sim.nodeId && !sim.ended && !sim.awaiting && guard < 300) {
    guard += 1;
    const node = byId.get(sim.nodeId);
    if (!node) {
      push(sim, { from: "system", text: "The next step could not be found.", muted: true });
      sim.ended = true;
      sim.nodeId = null;
      break;
    }
    const result = handleNode(node, sim, automation, byId, sim.context) || {};
    if (result.ended) {
      sim.ended = true;
      sim.nodeId = null;
      break;
    }
    if (result.awaiting) {
      sim.awaiting = result.awaiting;
      break;
    }
    sim.nodeId = result.next;
    if (!sim.nodeId) {
      push(sim, { from: "system", text: "This branch stops here — no next step is connected.", muted: true });
      sim.ended = true;
    }
  }
  return sim;
}

export function createRun(automation, ctx, text) {
  const trigger = (automation.nodes || []).find((n) => n.type === "trigger");
  const sim = {
    messages: [],
    trace: [],
    variables: {
      first_name: ctx.contact?.name?.split(" ")[0] || "there",
    },
    awaiting: null,
    ended: false,
    nodeId: null,
    context: ctx,
    handoff: null,
    startedAt: nowIso(),
    triggerText: text,
  };

  if (!trigger) {
    push(sim, { from: "system", text: "This automation has no trigger yet.", muted: true });
    sim.ended = true;
    return sim;
  }

  push(sim, { from: "customer", text });
  const matched = matchKeywords(trigger.config.match, trigger.config.keywords, text);
  trace(
    sim,
    "Trigger",
    matched
      ? `“${text}” matched one of your trigger phrases (${String(trigger.config.match).replace("_", " ")}).`
      : `“${text}” did not match a trigger phrase. ${trigger.config.defaultReply ? "The default reply branch runs." : "No default reply is set, so nothing is sent."}`,
    matched ? "green" : "amber"
  );

  const key = matched ? "match" : "default";
  const next = trigger.config.defaultReply || matched ? branchTo(trigger, key) : null;
  if (!next) {
    push(sim, { from: "system", text: matched ? "This trigger branch is not connected to a step yet." : "No match and no default reply — the message is left alone.", muted: true });
    sim.ended = true;
    return sim;
  }
  sim.nodeId = next;
  return advance(sim, automation);
}

export function chooseOption(current, automation, optionId) {
  const sim = clone(current);
  const awaiting = sim.awaiting;
  if (!awaiting || awaiting.type !== "choice") return sim;
  const option = (awaiting.options || []).find((o) => o.id === optionId);
  if (!option) return sim;
  push(sim, { from: "customer", text: option.label });
  if (awaiting.saveTo) setVar(sim, awaiting.saveTo, option.id);
  trace(sim, "Choice", `Tapped “${option.label}” → stable option ID ${option.id}. The branch for that ID is followed even if the visible label changes.`, "sky");
  sim.awaiting = null;
  sim.nodeId = option.to;
  if (!option.to) {
    push(sim, { from: "system", text: `Option “${option.label}” has no destination yet.`, muted: true });
    sim.ended = true;
    return sim;
  }
  return advance(sim, automation);
}

function invalidReply(sim, automation, node) {
  const cfg = node.config;
  const waiting = sim.awaiting;
  waiting.invalidReplies = (waiting.invalidReplies || 0) + 1;
  const branch = cfg.invalidReplyMode === "branch" ? "invalid" :
    cfg.maxInvalidReplies != null && waiting.invalidReplies >= cfg.maxInvalidReplies ? "retry_limit" : null;
  if (branch) {
    sim.awaiting = null;
    sim.nodeId = branchTo(node, branch);
    trace(sim, node.title, branch === "invalid" ? "Invalid reply branch." : "Retry limit reached.", "amber");
    return sim.nodeId ? advance(sim, automation) : { ...sim, ended:true };
  }
  const menu = waiting.type === "choice";
  // Retain the demo's original retry bubbles for existing simulations.
  if (!cfg.invalidReplyMode && cfg.maxInvalidReplies == null && !(menu && cfg.retryMessage)) {
    if (menu) {
      push(sim, { from:"automation", node:"Choice retry", options:waiting.options, numbered:true,
        text:"That option isn't available any more. Tap one of the current choices, or reply with its number." });
    } else {
      push(sim, { from:"automation", node:"Validation retry", text:renderTemplate(cfg.retryMessage, sim.variables, sim.context) });
    }
    trace(sim, node.title, "Invalid reply. The question stays open.", "amber");
    return sim;
  }
  const message = cfg.retryMessage || (menu ? "" : "Please try again.");
  if (message.trim()) push(sim, { from:"automation", node:node.title, text:message });
  if (cfg.invalidReplyMode !== "message") {
    push(sim, { from:"automation", node:node.title, text:renderTemplate(cfg.question, sim.variables, sim.context),
      ...(menu ? { options:waiting.options, numbered:true } : {}) });
  }
  trace(sim, node.title, "Invalid reply. Waiting again for " + (cfg.timeoutMinutes ?? 30) + " min.", "amber");
  return sim;
}

export function submitInput(current, automation, text) {
  const sim = clone(current);
  if (sim.ended || !sim.awaiting) return sim;
  const byId = new Map((automation.nodes || []).map((n) => [n.id, n]));

  if (sim.awaiting.type === "choice") {
    const awaited = sim.awaiting;
    const node = byId.get(awaited.nodeId);
    const { option, tryAI } = localChoice(node?.config || {}, awaited.options, text || "");
    if (!option) {
      push(sim, { from: "customer", text });
      if (tryAI) trace(sim, "Choice", "Preview skips AI and shows the invalid reply path.", "amber");
      return node ? invalidReply(sim, automation, node) : sim;
    }
    push(sim, { from: "customer", text });
    if (awaited.saveTo) setVar(sim, awaited.saveTo, option.id);
    trace(sim, "Choice", `Replied “${option.label}” → option ID ${option.id}.`, "sky");
    sim.awaiting = null;
    sim.nodeId = option.to;
    return option.to ? advance(sim, automation) : { ...sim, ended: true };
  }

  const node = byId.get(sim.awaiting.nodeId);
  if (!node) return sim;
  const config = node.config;
  push(sim, { from: "customer", text });
  const valid = validateAnswer(config, text);
  if (!valid) return invalidReply(sim, automation, node);
  setVar(sim, config.saveTo, (text || "").trim());
  trace(sim, "Answer saved", `Saved “${(text || "").trim()}” to ${config.saveTo}.`, "green");
  sim.awaiting = null;
  sim.nodeId = branchTo(node, "valid");
  if (!sim.nodeId) {
    push(sim, { from: "system", text: "The “Reply received” branch is not connected yet.", muted: true });
    return { ...sim, ended: true };
  }
  return advance(sim, automation);
}

export function simulateTimeout(current, automation) {
  const sim = clone(current);
  if (!sim.awaiting) {
    push(sim, { from: "system", text: "Nothing is waiting for a reply right now.", muted: true });
    return sim;
  }
  const node = (automation.nodes || []).find((n) => n.id === sim.awaiting.nodeId);
  push(sim, { from: "system", text: "No reply after " + (node?.config.timeoutMinutes ?? 30) + " min (simulated timeout).", muted: true, timeout: true });
  sim.awaiting = null;
  const next = node ? branchTo(node, "timeout") : null;
  if (!next) {
    push(sim, { from: "system", text: "No no-reply path is connected on this step.", muted: true });
    return { ...sim, ended: true };
  }
  trace(sim, "No reply", "The wait timed out, so the flow follows its no-reply branch.", "amber");
  sim.nodeId = next;
  return advance(sim, automation);
}
// Pure preview. Never resolve credentials or dispatch requests from the editor.
export function previewOperations(nodes, outcome) {
  return nodes.flatMap(n => {
    if (n.type === "fork") return [n.branches.length + " lookups start together"];
    if (n.type === "background") return ["Queue " + n.title + " and continue"];
    if (n.type === "action" && n.config.forkId) return [n.title + " returns " + n.config.saveTo];
    if (n.type !== "action" && n.type !== "join") return [];
    const to = n.branches.find(b => b.key === outcome)?.to;
    return [n.title + " / " + outcome.replaceAll("_", " ") + " -> " +
      (nodes.find(step => step.id === to)?.title || "Choose a destination")];
  });
}
