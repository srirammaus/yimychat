export const DEFAULT_REPLY_MINUTES = 30;
export const MAX_REPLY_MINUTES = 525600;

export function replySummary(config) {
  const mode = config.invalidReplyMode || "repeat";
  if (mode === "branch") return "Route the first invalid reply";
  const action = mode === "message" ? "Retry message only" : "Repeat prompt";
  return action + (config.maxInvalidReplies == null ? " · Unlimited retries" :
    " · Route after " + config.maxInvalidReplies + (config.maxInvalidReplies === 1 ? " invalid reply" : " invalid replies"));
}

// Keep the canvas, sidebar and Add step menu on the same branch labels.
// Older drafts may omit the timeout branch or carry the original 30-minute label.
export function withReplyBranches(node, patch = {}) {
  if (!["ask", "choices"].includes(node.type)) return node;
  const config = { ...node.config, ...patch };
  const old = node.branches || [];
  const branches = old.filter(b => !["timeout", "invalid", "retry_limit"].includes(b.key));
  const add = (key, label) => branches.push({key, label, to:old.find(b => b.key === key)?.to || null});
  const minutes = config.timeoutMinutes ?? DEFAULT_REPLY_MINUTES;
  add("timeout", minutes ? "No reply in " + minutes + " min" : "No reply");
  if (config.invalidReplyMode === "branch") {
    delete config.maxInvalidReplies;
    add("invalid", "Invalid reply");
  } else if (config.maxInvalidReplies != null) {
    add("retry_limit", "Retry limit reached");
  }
  return { ...node, config, branches };
}

export function replyIssue(node) {
  const { config, branches } = node;
  const minutes = config.timeoutMinutes ?? DEFAULT_REPLY_MINUTES;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_REPLY_MINUTES)
    return "Use a whole number of minutes from 1 to 525600.";
  const limit = config.maxInvalidReplies;
  if (limit != null && (!Number.isSafeInteger(limit) || limit < 1))
    return "Enter a positive whole number of invalid replies.";
  if (config.invalidReplyMode === "message" && !config.retryMessage?.trim())
    return "Enter a retry message.";
  const missing = branches.find(b => ["invalid", "retry_limit"].includes(b.key) && !b.to);
  return missing ? "Connect the " + missing.label.toLowerCase() + " branch." : "";
}
