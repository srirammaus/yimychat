import { createNode } from "./nodeCatalog";

export const outcomes = () => [
  ["success", "Success"], ["business_error", "Rejected"],
  ["technical_error", "Technical error"], ["timeout", "Timeout"],
].map(([key, label]) => ({ key, label, to: null }));

export function configure(node, spec, name) {
  return { ...node, title: spec?.name || node.title, config: {
    ...node.config, actionKey: spec?.key || "", saveTo: name, timeoutSeconds: 20,
    inputMap: (spec?.inputs || []).map(field => ({ name: field, from: field })),
  }};
}

export function resize(group, count, actions) {
  const fork = group[0];
  const reads = actions.filter(a => a.readOnly);
  const lanes = group.filter(n => n.type === "action").slice(0, count);
  while (lanes.length < count) {
    const spec = reads[lanes.length % reads.length];
    const lane = configure(createNode("action"), spec, "result" + (lanes.length + 1));
    lane.config.forkId = fork.id;
    lane.branches = [{ key: "next", label: "Join", to: fork.config.joinId }];
    lanes.push(lane);
  }
  const branches = lanes.map((n, i) => ({ key: n.id, label: "Lane " + (i + 1), to: n.id }));
  return [{ ...fork, branches }, ...lanes, group.at(-1)];
}

export function buildGroup(fork, actions, next) {
  const join = createNode("join");
  join.config = { forkId: fork.id };
  join.branches = outcomes();
  join.branches[0].to = next;
  fork.config = { joinId: join.id, timeoutSeconds: 20 };
  return resize([fork, join], 2, actions);
}

export function groupFor(nodes, node) {
  const id = node.type === "fork" ? node.id : node.config.forkId;
  if (!id) return [node];
  const fork = nodes.find(n => n.id === id);
  return [fork, ...fork.branches.map(b => nodes.find(n => n.id === b.to)),
    nodes.find(n => n.id === fork.config.joinId)];
}

export function copyGroup(group) {
  const ids = new Map(group.map(n => [n.id, createNode(n.type).id]));
  return group.map(n => ({
    ...n, id: ids.get(n.id), position: undefined, title: n.title + " copy",
    config: { ...n.config, forkId: ids.get(n.config.forkId), joinId: ids.get(n.config.joinId) },
    branches: n.branches.map(b => ({ ...b, key: ids.get(b.key) || b.key, to: ids.get(b.to) || null })),
  }));
}

export function sources(node) {
  if (!node || node.type === "fork" || (node.type === "action" && node.config.forkId)) return [];
  return [...(node.config.options || []).map(o => ({ ...o, key: o.id })),
    ...node.branches.filter(b => b.key !== "default" || node.config.defaultReply)];
}
