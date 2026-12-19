// Replaceable API-client layer.
// Every screen reads through this module only. Today it serves seeded demo data
// from memory; later the same methods can be pointed at the YimyChat Python
// Core API without touching a single component. No credentials live here.

import { createSeedDb } from "./mockData";

const STORAGE_KEY = "yimychat.workspace.v1";
function loadDb() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    if (saved?.version === 1 && saved.data) return saved.data;
  } catch {
    // Start with a fresh demo workspace when stored data is unavailable.
  }
  return createSeedDb();
}

let db = import.meta.env.MODE === "demo" ? loadDb() : null;
const wait = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = (value) => JSON.parse(JSON.stringify(value));

function persistDb() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, data: db }));
  } catch {
    // Keep the current session usable if browser storage is unavailable.
  }
}

function findAutomation(id) {
  return db.automations.find((a) => a.id === id);
}

export const yimyApi = {
  snapshot() {
    return clone(db);
  },

  async bootstrap() {
    await wait(220);
    return this.snapshot();
  },

  // ---- automations ------------------------------------------------------
  async saveAutomationDraft(id, nodes) {
    await wait(500);
    const automation = findAutomation(id);
    if (!automation) throw new Error("Automation not found");
    automation.nodes = clone(nodes);
    automation.updatedAt = new Date().toISOString();
    automation.status = automation.status === "live" ? "live" : "draft";
    persistDb();
    return clone(automation);
  },

  async publishAutomation(id) {
    await wait(700);
    const automation = findAutomation(id);
    if (!automation) throw new Error("Automation not found");
    const app = db.applications.find((a) => a.id === automation.appId);
    const version = (automation.versions?.[0]?.version || 0) + 1;
    automation.versions = [
      {
        version,
        publishedAt: new Date().toISOString(),
        note: "Published from the builder (demo).",
      },
      ...(automation.versions || []),
    ];
    automation.status = "live";
    if (app) {
      app.publishedVersion = version;
      app.draftVersion = version;
      app.publishedAt = new Date().toISOString();
    }
    persistDb();
    return clone(automation);
  },

  async createAutomation(appId, payload) {
    await wait(220);
    const id = `a_${Date.now()}`;
    const automation = {
      id,
      appId,
      name: payload.name,
      description: payload.description || "",
      folder: payload.folder || "Drafts",
      tags: payload.tags || [],
      connectionId: payload.connectionId,
      status: "draft",
      runs7d: 0,
      updatedAt: new Date().toISOString(),
      nodes: payload.nodes || [],
      versions: [],
    };
    db.automations.unshift(automation);
    persistDb();
    return clone(automation);
  },

  async duplicateAutomation(id) {
    await wait(220);
    const source = findAutomation(id);
    if (!source) throw new Error("Automation not found");
    const copy = clone(source);
    copy.id = `a_${Date.now()}`;
    copy.name = `${source.name} copy`;
    copy.status = "draft";
    copy.runs7d = 0;
    copy.versions = [];
    copy.updatedAt = new Date().toISOString();
    db.automations.unshift(copy);
    persistDb();
    return clone(copy);
  },

  // ---- application / workspace ------------------------------------------
  async updateApplication(id, patch) {
    await wait(160);
    const app = db.applications.find((a) => a.id === id);
    if (app) Object.assign(app, patch);
    persistDb();
    return clone(app);
  },

  async updateConnection(id, patch) {
    await wait(160);
    const conn = db.connections.find((c) => c.id === id);
    if (conn) Object.assign(conn, patch);
    persistDb();
    return clone(conn);
  },

  // ---- contacts / conversations ----------------------------------------
  async updateContact(id, patch) {
    await wait(160);
    const contact = db.contacts.find((c) => c.id === id);
    if (contact) Object.assign(contact, patch);
    persistDb();
    return clone(contact);
  },

  async updateConversation(id, patch) {
    await wait(140);
    const conv = db.conversations.find((c) => c.id === id);
    if (conv) Object.assign(conv, patch);
    persistDb();
    return clone(conv);
  },

  async addConversationMessage(id, message) {
    await wait(120);
    const conv = db.conversations.find((c) => c.id === id);
    if (!conv) throw new Error("Conversation not found");
    conv.messages.push({
      id: `m_${Date.now()}`,
      at: new Date().toISOString(),
      ...message,
    });
    conv.lastAt = new Date().toISOString();
    persistDb();
    return clone(conv);
  },

  // ---- business actions / knowledge ------------------------------------
  async updateAction(id, patch) {
    await wait(160);
    const action = db.actions.find((a) => a.id === id);
    if (action) Object.assign(action, patch);
    persistDb();
    return clone(action);
  },

  async addAction(appId, payload) {
    await wait(240);
    const action = {
      id: `act_${Date.now()}`,
      appId,
      base: "",
      auth: "Bearer token",
      secretMasked: "•••• demo",
      timeoutSeconds: 8,
      retry: 1,
      idempotent: false,
      inputs: [],
      outputs: [],
      lastTest: null,
      mock: { success: {}, business_error: "Demo business error" },
      ...payload,
    };
    db.actions.push(action);
    persistDb();
    return clone(action);
  },

  async addKnowledgeSource(collectionId, source) {
    await wait(200);
    const collection = db.knowledge.find((k) => k.id === collectionId);
    if (!collection) throw new Error("Collection not found");
    collection.sources.unshift({
      id: `src_${Date.now()}`,
      status: "processing",
      addedAt: new Date().toISOString().slice(0, 10),
      size: "—",
      ...source,
    });
    collection.updatedAt = new Date().toISOString();
    persistDb();
    return clone(collection);
  },

  async addKnowledgeCollection(appId, payload) {
    await wait(180);
    const collection = {
      id: `kb_${Date.now()}`,
      appId,
      name: payload.name,
      audience: payload.audience || "customer",
      description: payload.description || "",
      updatedAt: new Date().toISOString(),
      sources: [],
    };
    db.knowledge.push(collection);
    persistDb();
    return clone(collection);
  },

  // ---- team -------------------------------------------------------------
  async addMember(member) {
    await wait(200);
    db.members.push({ id: `mem_${Date.now()}`, seat: "Full", lastActive: "Invite pending (demo)", ...member });
    persistDb();
    return this.snapshot();
  },
};

