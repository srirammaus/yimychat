// Mock implementation of the Core API repository.
// Swap this file for an HTTP adapter in src/api/client.js — nothing in the UI
// talks to Service A/B directly, and no secrets are stored anywhere.

import { createSeed, SEED_VERSION, DEMO_RECEIPT_IMAGE } from './seed';

const STORAGE_KEY = 'yimychat.demo.v1';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = (value) => JSON.parse(JSON.stringify(value));
const uid = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

function hydrate() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeed();
    const parsed = JSON.parse(raw);
    if (parsed?.version !== SEED_VERSION) return createSeed();
    return parsed.data;
  } catch {
    return createSeed();
  }
}

let db = hydrate();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: SEED_VERSION, data: db }));
  } catch {
    /* a full or blocked storage quota should never break the demo */
  }
}

function commit(next) {
  db = next;
  persist();
  listeners.forEach((listener) => listener());
}

async function mutate(fn, ms = 340) {
  await delay(ms);
  const next = clone(db);
  const result = fn(next);
  commit(next);
  return result ?? null;
}

// ---------- templates ----------

function orderSupportSteps() {
  const seed = createSeed();
  return clone(seed.flows[0].steps);
}

function appointmentSteps() {
  return [
    {
      id: 'a_welcome',
      type: 'choices',
      title: 'Welcome menu',
      prompt: 'Hi! I can help you with appointments. What would you like to do?',
      options: [
        { id: 'a_book', label: 'Book an appointment', next: 'a_ask_name' },
        { id: 'a_change', label: 'Change an appointment', next: 'a_ai' },
        { id: 'a_human', label: 'Talk to our team', next: 'a_handoff' },
      ],
    },
    {
      id: 'a_ask_name',
      type: 'ask',
      title: 'Ask for a name',
      prompt: 'What name should the booking be under?',
      field: 'name',
      saveAs: 'customer_name',
      validation: { type: 'text', minLength: 2, message: 'Please enter your name.' },
      next: 'a_confirm',
    },
    {
      id: 'a_confirm',
      type: 'message',
      title: 'Confirm booking',
      text: 'Thanks {{customer_name}} — a teammate will confirm a time with you shortly.',
      next: 'a_end',
    },
    {
      id: 'a_ai',
      type: 'ai',
      title: 'Ask AI',
      instruction: 'Answer questions about opening hours and appointment changes.',
      knowledgeIds: [],
      next: 'a_end',
    },
    {
      id: 'a_handoff',
      type: 'handoff',
      title: 'Transfer to a person',
      team: 'Support team',
      text: 'I am passing you to a teammate who can help with this.',
      next: 'a_end',
    },
    { id: 'a_end', type: 'end', title: 'End conversation', text: 'Anything else I can help with?' },
  ];
}

function generalSteps() {
  return [
    {
      id: 'g_welcome',
      type: 'choices',
      title: 'Welcome menu',
      prompt: 'Hello! How can we help today?',
      options: [
        { id: 'g_ai', label: 'Ask a question', next: 'g_ai_step' },
        { id: 'g_human', label: 'Talk to our team', next: 'g_handoff' },
      ],
    },
    {
      id: 'g_ai_step',
      type: 'ai',
      title: 'Ask AI',
      instruction: 'Answer general questions using the knowledge attached to this application.',
      knowledgeIds: [],
      next: 'g_end',
    },
    {
      id: 'g_handoff',
      type: 'handoff',
      title: 'Transfer to a person',
      team: 'Support team',
      text: 'A teammate will reply here shortly.',
      next: 'g_end',
    },
    { id: 'g_end', type: 'end', title: 'End conversation', text: 'Thanks for getting in touch.' },
  ];
}

const TEMPLATES = {
  order_support: { name: 'Order support', steps: orderSupportSteps },
  appointment_requests: { name: 'Appointment requests', steps: appointmentSteps },
  general_support: { name: 'General support', steps: generalSteps },
};

// ---------- simulated business action outcomes ----------

const ACTION_RESULTS = {
  success: {
    outcome: 'success',
    data: { order_id: 'NS-10482', status: 'shipped', expected_delivery: 'Fri, 20 Nov', verified: true },
    message: 'Simulated call succeeded.',
  },
  unauthorized: {
    outcome: 'unauthorized',
    data: { verified: false },
    message: "This order isn't linked to the customer in this conversation.",
  },
  timeout: {
    outcome: 'timeout',
    data: {},
    message: 'The order system did not respond within 4.0 seconds.',
  },
  business_error: {
    outcome: 'business_error',
    data: {},
    message: 'The order system returned: order not found.',
  },
};

const find = (list, id) => list.find((item) => item.id === id);

export const api = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot() {
    return db;
  },
  async reset() {
    db = createSeed();
    commit(db);
    return db;
  },

  workspaces: {
    async update(workspaceId, patch) {
      return mutate((next) => {
        const workspace = find(next.workspaces, workspaceId);
        if (workspace) Object.assign(workspace, patch);
      }, 320);
    },
    async setActive(workspaceId) {
      return mutate((next) => {
        const workspace = find(next.workspaces, workspaceId);
        if (!workspace) throw new Error('Workspace not found');
        next.activeWorkspaceId = workspaceId;
        const firstApp = next.applications.find((a) => a.workspaceId === workspaceId);
        next.activeApplicationId = firstApp ? firstApp.id : null;
      }, 160);
    },
  },

  applications: {
    async setActive(applicationId) {
      return mutate((next) => {
        const app = find(next.applications, applicationId);
        if (!app) throw new Error('Application not found');
        next.activeApplicationId = applicationId;
        next.activeWorkspaceId = app.workspaceId;
      }, 180);
    },

    async create({ workspaceName, workspaceId, name, useCase, mode, templateId }) {
      return mutate((next) => {
        let targetWorkspaceId = workspaceId;
        if (workspaceName) {
          const workspace = {
            id: uid('ws'),
            name: workspaceName,
            plan: 'Free plan',
            memberCount: 1,
            createdAt: new Date().toISOString(),
          };
          next.workspaces.push(workspace);
          targetWorkspaceId = workspace.id;
        }
        const template = TEMPLATES[templateId] || TEMPLATES.order_support;
        const application = {
          id: uid('app'),
          workspaceId: targetWorkspaceId || next.activeWorkspaceId,
          name: name || 'New application',
          businessName: workspaceName || next.workspaces.find((w) => w.id === (targetWorkspaceId || next.activeWorkspaceId))?.name || 'My business',
          useCase: useCase || '',
          mode,
          status: 'draft',
          channelId: null,
          createdAt: new Date().toISOString(),
          templateId,
        };
        next.applications.push(application);

        // The order support starter comes with its two approved actions so the
        // new application is testable straight away. Other templates stay guided.
        let steps = template.steps();
        if (templateId === 'order_support') {
          const seedActions = createSeed().actions;
          const verifyId = uid('act');
          const trackId = uid('act');
          const source = seedActions.filter((a) => a.applicationId === 'app_store');
          source.forEach((action) => {
            next.actions.push({
              ...clone(action),
              id: action.id === 'act_verify' ? verifyId : trackId,
              applicationId: application.id,
              lastTestedAt: null,
              lastTestOutcome: null,
            });
          });
          steps = steps.map((step) =>
            step.type === 'action'
              ? {
                  ...step,
                  actionId: step.actionId === 'act_verify' ? verifyId : step.actionId === 'act_track' ? trackId : step.actionId,
                }
              : step.type === 'ai'
                ? { ...step, knowledgeIds: [] }
                : step
          );
          const orderApi = next.connections.find((c) => c.id === 'conn_order_api');
          if (orderApi) orderApi.allowedApplicationIds = [...new Set([...orderApi.allowedApplicationIds, application.id])];
        }

        next.flows.push({
          id: uid('flow'),
          applicationId: application.id,
          name: template.name,
          startStepId: steps[0].id,
          updatedAt: new Date().toISOString(),
          steps,
        });
        next.knowledge.push({
          id: uid('kb'),
          applicationId: application.id,
          name: 'Help centre',
          description: 'Sources used when AI assistance replies.',
          sources: [],
        });
        next.channels.push({
          id: uid('ch'),
          applicationId: application.id,
          kind: 'web',
          provider: 'YimyChat Web Chat',
          name: 'Web chat',
          deliveryMode: 'api',
          status: 'connected',
          lastCheckedAt: new Date().toISOString(),
          demo: true,
          capabilities: { buttons: true, lists: true, images: true, numbered: false, maxButtons: 10, textLimit: 2000 },
          advanced: { publicKey: 'pk_demo_••••0000' },
        });
        next.activeApplicationId = application.id;
        next.activeWorkspaceId = application.workspaceId;
        return { applicationId: application.id };
      }, 900);
    },

    async update(applicationId, patch) {
      return mutate((next) => {
        const app = find(next.applications, applicationId);
        Object.assign(app, patch);
      }, 220);
    },
  },

  flows: {
    async save(applicationId, { steps, startStepId }) {
      await delay(560);
      if (db.demo.simulateSaveFailures) {
        throw new Error('Demo save failure is switched on.');
      }
      return mutate((next) => {
        const flow = next.flows.find((f) => f.applicationId === applicationId);
        if (!flow) throw new Error('Flow not found');
        flow.steps = clone(steps);
        if (startStepId) flow.startStepId = startStepId;
        flow.updatedAt = new Date().toISOString();
        return { savedAt: flow.updatedAt };
      }, 0);
    },
  },

  releases: {
    async publish(applicationId, { summary }) {
      return mutate((next) => {
        const flow = next.flows.find((f) => f.applicationId === applicationId);
        const app = find(next.applications, applicationId);
        const existing = next.releases.filter((r) => r.applicationId === applicationId);
        const version = existing.reduce((max, r) => Math.max(max, r.version), 0) + 1;
        const release = {
          id: uid('rel'),
          applicationId,
          version,
          publishedAt: new Date().toISOString(),
          publishedBy: 'Ava Chen',
          summary: summary || 'Published from the draft flow.',
          steps: clone(flow.steps),
          fingerprint: `v${version}-${Date.now()}`,
        };
        next.releases.unshift(release);
        app.status = 'published';
        flow.publishedVersion = version;
        return release;
      }, 1100);
    },
  },

  actions: {
    async save(actionId, patch) {
      return mutate((next) => {
        const action = find(next.actions, actionId);
        Object.assign(action, clone(patch));
      }, 480);
    },
    async create(applicationId, patch) {
      return mutate((next) => {
        const action = {
          id: uid('act'),
          applicationId,
          name: patch.name || 'New action',
          connectionId: patch.connectionId || '',
          method: patch.method || 'GET',
          path: patch.path || '',
          enabled: true,
          inputs: patch.inputs || [{ name: 'order_id', label: 'Order number', required: true, example: 'NS-10482' }],
          resultFields: patch.resultFields || [{ key: 'status', label: 'Status' }],
          confirmation: patch.confirmation || 'none',
          lastTestedAt: null,
          lastTestOutcome: null,
          advanced: { timeoutMs: 4000, retries: 1, authHeader: 'Not set', mapping: '' },
        };
        next.actions.push(action);
        return action;
      }, 520);
    },
    async test(actionId, input, scenario = 'success') {
      await delay(1100);
      const result = ACTION_RESULTS[scenario] || ACTION_RESULTS.success;
      const response = { ...result, input, simulated: true, at: new Date().toISOString() };
      const next = clone(db);
      const action = find(next.actions, actionId);
      if (action) {
        action.lastTestedAt = response.at;
        action.lastTestOutcome = response.outcome;
      }
      commit(next);
      return response;
    },
    async setEnabled(actionId, enabled) {
      return mutate((next) => {
        const action = find(next.actions, actionId);
        action.enabled = enabled;
      }, 300);
    },
  },

  connections: {
    async setStatus(connectionId, status) {
      return mutate((next) => {
        const connection = find(next.connections, connectionId);
        connection.status = status;
        connection.lastCheckedAt = new Date().toISOString();
      }, 900);
    },
    async check(connectionId) {
      await delay(900);
      return mutate((next) => {
        const connection = find(next.connections, connectionId);
        connection.lastCheckedAt = new Date().toISOString();
        return { status: connection.status };
      }, 0);
    },
    async setAppAccess(connectionId, applicationId, allowed) {
      return mutate((next) => {
        const connection = find(next.connections, connectionId);
        const set = new Set(connection.allowedApplicationIds);
        if (allowed) set.add(applicationId);
        else set.delete(applicationId);
        connection.allowedApplicationIds = [...set];
      }, 260);
    },
  },

  knowledge: {
    async addSource(collectionId, { name, type, sizeKb }) {
      const sourceId = uid('src');
      const created = await mutate((next) => {
        const collection = find(next.knowledge, collectionId);
        collection.sources.unshift({
          id: sourceId,
          name,
          type,
          sizeKb,
          status: 'processing',
          progress: 12,
          uploadedAt: new Date().toISOString(),
          applicationIds: [collection.applicationId],
          passages: 0,
        });
        return sourceId;
      }, 420);

      [45, 70].forEach((progress, index) => {
        setTimeout(() => {
          const next = clone(db);
          const collection = next.knowledge.find((k) => k.id === collectionId);
          const source = collection?.sources.find((s) => s.id === created);
          if (source && source.status === 'processing') {
            source.progress = progress;
            commit(next);
          }
        }, 1400 * (index + 1));
      });

      setTimeout(() => {
        const next = clone(db);
        const collection = next.knowledge.find((k) => k.id === collectionId);
        const source = collection?.sources.find((s) => s.id === created);
        if (source && source.status === 'processing') {
          source.status = 'ready';
          source.progress = 100;
          source.passages = 12;
          commit(next);
        }
      }, 4400);
      return created;
    },
    async retrySource(collectionId, sourceId) {
      await mutate((next) => {
        const collection = find(next.knowledge, collectionId);
        const source = collection.sources.find((s) => s.id === sourceId);
        source.status = 'processing';
        source.progress = 20;
        source.error = null;
      }, 420);
      setTimeout(() => {
        const next = clone(db);
        const collection = next.knowledge.find((k) => k.id === collectionId);
        const source = collection?.sources.find((s) => s.id === sourceId);
        if (source && source.status === 'processing') {
          source.status = 'ready';
          source.progress = 100;
          source.passages = 8;
          commit(next);
        }
      }, 3200);
    },
    async removeSource(collectionId, sourceId) {
      return mutate((next) => {
        const collection = find(next.knowledge, collectionId);
        collection.sources = collection.sources.filter((s) => s.id !== sourceId);
      }, 300);
    },
    async setSourceApp(collectionId, sourceId, applicationId, allowed) {
      return mutate((next) => {
        const collection = find(next.knowledge, collectionId);
        const source = collection.sources.find((s) => s.id === sourceId);
        const set = new Set(source.applicationIds);
        if (allowed) set.add(applicationId);
        else set.delete(applicationId);
        source.applicationIds = [...set];
      }, 240);
    },
  },

  channels: {
    async setDeliveryMode(channelId, deliveryMode) {
      return mutate((next) => {
        const channel = next.channels.find((c) => c.id === channelId);
        channel.deliveryMode = deliveryMode;
      }, 320);
    },
    async connect(channelId) {
      return mutate((next) => {
        const channel = next.channels.find((c) => c.id === channelId);
        channel.status = 'connected';
        channel.lastCheckedAt = new Date().toISOString();
      }, 1200);
    },
    async setPrimary(applicationId, channelId) {
      return mutate((next) => {
        const app = find(next.applications, applicationId);
        app.channelId = channelId;
      }, 220);
    },
  },

  conversations: {
    async takeOver(conversationId) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.assignedToId = 'u_self';
        conversation.botPaused = true;
        conversation.status = 'assigned';
        conversation.messages.push({
          id: uid('m'),
          role: 'system',
          text: 'You took over this conversation. Automatic replies are paused.',
          at: new Date().toISOString(),
          source: 'system',
          status: 'delivered',
        });
      }, 500);
    },
    async returnToBot(conversationId) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.assignedToId = null;
        conversation.botPaused = false;
        conversation.status = 'bot';
        conversation.messages.push({
          id: uid('m'),
          role: 'system',
          text: 'Returned to the bot. Automatic replies are on again.',
          at: new Date().toISOString(),
          source: 'system',
          status: 'delivered',
        });
      }, 600);
    },
    async sendReply(conversationId, text) {
      const id = uid('m');
      await mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.messages.push({
          id,
          role: 'agent',
          text,
          at: new Date().toISOString(),
          source: 'human',
          agentName: 'Ava Chen',
          status: 'sending',
        });
        conversation.lastMessageAt = new Date().toISOString();
      }, 200);

      setTimeout(() => {
        const next = clone(db);
        const conversation = find(next.conversations, conversationId);
        const message = conversation?.messages.find((m) => m.id === id);
        if (message && message.status === 'sending') {
          message.status = 'delivered';
          commit(next);
        }
      }, 1000);
      return id;
    },
    async retrySend(conversationId, messageId) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.messages = conversation.messages.filter(
          (m) => !(m.role === 'system' && m.text.includes('did not send'))
        );
        const message = conversation.messages.find((m) => m.id === messageId);
        if (message) {
          message.status = 'delivered';
          message.text = `${message.text} (resent once)`;
        }
      }, 900);
    },
    async setStatus(conversationId, status) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.status = status;
        if (status === 'resolved') {
          conversation.assignedToId = null;
          conversation.botPaused = false;
        }
      }, 320);
    },
    async assign(conversationId, memberId) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        const member = find(next.team, memberId);
        conversation.assignedToId = memberId;
        if (memberId) {
          conversation.botPaused = true;
          conversation.status = 'assigned';
          conversation.messages.push({
            id: uid('m'),
            role: 'system',
            text: `Assigned to ${member?.name || 'a teammate'}.`,
            at: new Date().toISOString(),
            source: 'system',
            status: 'delivered',
          });
        }
      }, 320);
    },
    async markRead(conversationId) {
      return mutate((next) => {
        const conversation = find(next.conversations, conversationId);
        conversation.unread = 0;
      }, 0);
    },
  },

  team: {
    async invite({ email, role }) {
      return mutate((next) => {
        const name = email
          .split('@')[0]
          .split(/[._-]/)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');
        next.team.push({
          id: uid('u'),
          name,
          email,
          role,
          status: 'invited',
          invitedAt: new Date().toISOString(),
          lastActive: null,
        });
      }, 800);
    },
    async setRole(memberId, role) {
      return mutate((next) => {
        const member = find(next.team, memberId);
        member.role = role;
      }, 300);
    },
    async remove(memberId) {
      return mutate((next) => {
        next.team = next.team.filter((m) => m.id !== memberId);
      }, 300);
    },
  },

  apiKeys: {
    async create(label) {
      return mutate((next) => {
        const key = {
          id: uid('key'),
          label: label || 'New key',
          masked: `yimy_live_••••${Math.random().toString(16).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
          lastUsedAt: null,
          status: 'active',
        };
        next.apiKeys.unshift(key);
        return { key, plainKey: `yimy_live_demo_${Math.random().toString(36).slice(2, 18)}` };
      }, 900);
    },
    async rotate(keyId) {
      return mutate((next) => {
        const key = find(next.apiKeys, keyId);
        key.masked = `yimy_live_••••${Math.random().toString(16).slice(2, 6)}`;
        key.createdAt = new Date().toISOString();
        key.lastUsedAt = null;
        return { key, plainKey: `yimy_live_demo_${Math.random().toString(36).slice(2, 18)}` };
      }, 900);
    },
    async revoke(keyId) {
      return mutate((next) => {
        next.apiKeys = next.apiKeys.filter((k) => k.id !== keyId);
      }, 400);
    },
  },

  settings: {
    async update(patch) {
      return mutate((next) => {
        Object.assign(next.settings, patch);
      }, 260);
    },
  },

  demo: {
    async setRole(role) {
      return mutate((next) => {
        next.demo.role = role;
      }, 120);
    },
    async setSaveFailures(value) {
      return mutate((next) => {
        next.demo.simulateSaveFailures = value;
      }, 60);
    },
  },
};

export { TEMPLATES, DEMO_RECEIPT_IMAGE };