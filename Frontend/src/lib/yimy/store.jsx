import React, { createContext, useContext, useEffect, useMemo, useState, useRef } from "react";
import { demo, request } from "./apiClient";
import { useAuth } from "../AuthContext";
import { yimyApi } from "./demoClient";

const YimyContext = createContext(null);

function DemoProvider({ children }) {
  const [db, setDb] = useState(() => yimyApi.snapshot());
  const [workspaceId, setWorkspaceId] = useState(() => window.localStorage.getItem("yimychat.workspace.selected") || "ws_northstar");
  const [applicationId, setApplicationId] = useState(() => window.localStorage.getItem("yimychat.application.selected") || "app_laundry");

  const refresh = () => setDb(yimyApi.snapshot());

  const workspace = useMemo(
    () => db?.workspaces.find((w) => w.id === workspaceId) || null,
    [db, workspaceId]
  );

  const applications = useMemo(
    () => (db?.applications || []).filter((a) => a.workspaceId === workspaceId),
    [db, workspaceId]
  );

  const application = useMemo(() => {
    return applications.find((a) => a.id === applicationId) || applications[0] || null;
  }, [applications, applicationId]);

  const activeAppId = application?.id;

  const selectWorkspace = (id) => {
    window.localStorage.setItem("yimychat.workspace.selected", id);
    setWorkspaceId(id);
    const firstApp = (db?.applications || []).find((a) => a.workspaceId === id);
    if (firstApp) setApplicationId(firstApp.id);
  };

  const selectApplication = (id) => {
    window.localStorage.setItem("yimychat.application.selected", id);
    setApplicationId(id);
  };

  const scope = useMemo(() => {
    if (!db) {
      return {
        connections: [],
        automations: [],
        contacts: [],
        conversations: [],
        actions: [],
        knowledge: [],
        teams: [],
        broadcasts: [],
        runs: [],
        members: [],
      };
    }
    return {
      connections: db.connections.filter((c) => c.workspaceId === workspaceId),
      automations: db.automations.filter((a) => a.appId === activeAppId),
      contacts: db.contacts.filter((c) => c.appId === activeAppId),
      conversations: db.conversations.filter((c) => c.appId === activeAppId),
      actions: db.actions.filter((a) => a.appId === activeAppId),
      knowledge: db.knowledge.filter((k) => k.appId === activeAppId),
      teams: db.teams.filter((t) => t.appId === activeAppId),
      broadcasts: db.broadcasts.filter((b) => b.appId === activeAppId),
      runs: db.runs.filter((r) => r.appId === activeAppId),
      members: db.members,
    };
  }, [db, workspaceId, activeAppId]);

  const getAutomation = (id) => db?.automations.find((a) => a.id === id) || null;

  const mutations = {
    saveAutomationDraft: async (id, nodes) => {
      await yimyApi.saveAutomationDraft(id, nodes);
      refresh();
    },
    publishAutomation: async (id) => {
      const result = await yimyApi.publishAutomation(id);
      refresh();
      return result;
    },
    createAutomation: async (payload) => {
      const result = await yimyApi.createAutomation(activeAppId, payload);
      refresh();
      return result;
    },
    duplicateAutomation: async (id) => {
      const result = await yimyApi.duplicateAutomation(id);
      refresh();
      return result;
    },
    updateApplication: async (id, patch) => {
      await yimyApi.updateApplication(id, patch);
      refresh();
    },
    updateConnection: async (id, patch) => {
      await yimyApi.updateConnection(id, patch);
      refresh();
    },
    updateContact: async (id, patch) => {
      await yimyApi.updateContact(id, patch);
      refresh();
    },
    updateConversation: async (id, patch) => {
      await yimyApi.updateConversation(id, patch);
      refresh();
    },
    addConversationMessage: async (id, message) => {
      await yimyApi.addConversationMessage(id, message);
      refresh();
    },
    updateAction: async (id, patch) => {
      await yimyApi.updateAction(id, patch);
      refresh();
    },
    addAction: async (payload) => {
      const result = await yimyApi.addAction(activeAppId, payload);
      refresh();
      return result;
    },
    addKnowledgeSource: async (collectionId, source) => {
      await yimyApi.addKnowledgeSource(collectionId, source);
      refresh();
    },
    addKnowledgeCollection: async (payload) => {
      const result = await yimyApi.addKnowledgeCollection(activeAppId, payload);
      refresh();
      return result;
    },
    addMember: async (member) => {
      await yimyApi.addMember(member);
      refresh();
    },
  };

  const value = {
    db,
    loading: !db,
    workspace,
    workspaceId,
    applications,
    application,
    selectWorkspace,
    selectApplication,
    getAutomation,
    ...scope,
    ...mutations,
  };

  return <YimyContext.Provider value={value}>{children}</YimyContext.Provider>;
}

export function useYimy() {
  const ctx = useContext(YimyContext);
  if (!ctx) throw new Error("useYimy must be used inside YimyProvider");
  return ctx;
}

export function YimyProvider({ children }) {
  const { user } = useAuth();
  if (demo) return <DemoProvider>{children}</DemoProvider>;
  if (!user) return children;
  return <LiveWorkspace key={user.id} user={user}>{children}</LiveWorkspace>;
}

function LiveWorkspace({ user, children }) {
  const { logout } = useAuth();
  const revisions = useRef(new Map());
  const queues = useRef(new Map());
  const key = "yimychat.application." + user.id;
  const [selected, setSelected] = useState(() => localStorage.getItem(key));
  const [result, setResult] = useState(null);
  const workspaces = user.workspaces;
  const workspace = workspaces.find(w => w.applications.some(a => a.id === selected))
    || workspaces.find(w => w.applications.length);
  const applications = workspace?.applications || [];
  const application = applications.find(a => a.id === selected) || applications[0];
  const id = application?.id;
  const tenant = workspace?.id;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    request("/apps/" + id + "/workspace", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      if (data.tenant_id !== tenant || data.application.id !== id) throw new Error("Workspace mismatch");
      revisions.current = new Map(data.flows.map(flow => [flow.id, flow.draft_revision]));
      setResult({ id, data });
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error.status === 401) window.location.replace("/login");
      else setResult({ id, error: true });
    });
    return () => controller.abort();
  }, [id, tenant]);

  if (!id || result?.error && result.id === id) {
    return <div className="m-10 space-x-4">
      <p>{id ? "Workspace unavailable. Refresh to check your access." : "No application is assigned to your account."}</p>
      <button onClick={() => location.reload()}>Refresh</button>
      <button onClick={logout}>Sign out</button>
    </div>;
  }
  if (result?.id !== id) return <p className="m-10">Loading workspace…</p>;
  function selectApplication(next) {
    if (!next || next === id) return;
    localStorage.setItem(key, next);
    setResult(null);
    setSelected(next);
  }
  const { data } = result;
  const endpoint = "/apps/" + id + "/flows";
  const automations = data.flows.map(flow => ({
    ...flow, nodes: flow.draft_graph.nodes, folder: application.name,
    status: flow.published_version_id ? "live" : "draft",
  }));
  const connections = data.connections.map(item => ({
    ...item, label: item.provider.toUpperCase() + " · " + item.channel,
    status: item.connected ? "connected" : item.status,
  }));

  function merge(flow) {
    revisions.current.set(flow.id, flow.draft_revision);
    setResult(previous => {
      if (previous?.id !== id) return previous;
      const flows = previous.data.flows.filter(item => item.id !== flow.id);
      return { id, data: { ...previous.data, flows: [...flows, flow] } };
    });
    return flow;
  }

  function write(path, body, method = "POST") {
    return request(endpoint + path, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  }

  function saveAutomationDraft(fid, nodes) {
    const previous = queues.current.get(fid) || Promise.resolve();
    const save = previous.catch(() => {}).then(() => write("/" + fid + "/draft",
      { revision: revisions.current.get(fid), nodes }, "PUT")).then(merge);
    queues.current.set(fid, save);
    return save;
  }

  async function publishAutomation(fid) {
    await queues.current.get(fid);
    const result = await write("/" + fid + "/publish", { revision: revisions.current.get(fid) });
    setResult(previous => previous?.id !== id ? previous : {
      id, data: { ...previous.data, flows: previous.data.flows.map(flow =>
        flow.id === fid ? { ...flow, published_version_id: result.version_id } : flow) },
    });
    return result;
  }

  const value = {
    db: { workspaces }, workspace, workspaceId: tenant, applications, application: data.application,
    selectApplication, selectWorkspace: next => selectApplication(
      workspaces.find(w => w.id === next)?.applications[0]?.id),
    aiIntentAvailable: Boolean(data.ai_intent),
    setIntentAvailability: available => setResult(old => old?.id === id && old.data && old.data.ai_intent !== available
      ? { ...old, data: { ...old.data, ai_intent: available } } : old),
    updateActions: async (operation, kind, key) => {
      const suffix = key ? "?key=" + encodeURIComponent(key) : "";
      const actions = await request("/apps/" + id + "/actions/" + operation + "/" + kind + suffix, { method: "POST" });
      setResult(old => old?.id === id ? { ...old, data: { ...old.data, actions } } : old);
      return actions;
    },
    automations, connections, conversations: [], actions: data.actions || [], teams: [], knowledge: [],
    createAutomation: payload => write("", payload).then(merge),
    saveAutomationDraft, publishAutomation,
    updateConnection: item => setResult(previous => {
      if (previous?.id !== id) return previous;
      const others = previous.data.connections.filter(c => c.id !== item.id);
      return { id, data: { ...previous.data, connections: [...others, item] } };
    }),
  };  return <YimyContext.Provider value={value}>{children}</YimyContext.Provider>;
}


