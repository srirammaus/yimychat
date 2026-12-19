export const conversationStates = {
  bot_active: { label: "Bot active", tone: "teal" },
  open: { label: "Open", tone: "amber" },
  assigned: { label: "Assigned", tone: "indigo" },
  waiting: { label: "Waiting", tone: "sky" },
  resolved: { label: "Resolved", tone: "green" },
};

export const runOutcomes = {
  completed: { label: "Completed", tone: "green" },
  waiting: { label: "Waiting", tone: "amber" },
  handoff: { label: "Handoff", tone: "indigo" },
  failed: { label: "Failed", tone: "rose" },
};

export const connectionStatus = {
  connected: { label: "Connected", tone: "green" },
  available: { label: "Available", tone: "sky" },
  planned: { label: "Planned", tone: "neutral" },
  needs_setup: { label: "Needs setup", tone: "amber" },
};

export const actionStatus = {
  configured: { label: "Configured", tone: "green" },
  needs_setup: { label: "Needs setup", tone: "amber" },
  demo_only: { label: "Demo only", tone: "indigo" },
};

export const automationStatus = {
  live: { label: "Live", tone: "green" },
  draft: { label: "Draft", tone: "amber" },
  paused: { label: "Paused", tone: "neutral" },
};

export const sourceStatus = {
  ready: { label: "Ready", tone: "green" },
  processing: { label: "Processing", tone: "amber" },
  failed: { label: "Failed", tone: "rose" },
};