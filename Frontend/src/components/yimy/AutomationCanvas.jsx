import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Copy, Maximize, Minus, MoreHorizontal, Pencil, Plus, Trash2, X, ZoomIn } from 'lucide-react';
import { NODE_TYPES, NODE_TONES, nodeSummary } from '@/lib/yimy/nodeCatalog';

const CARD_W = 290;
const CARD_H = 142;
const GAP_X = 120;
const GAP_Y = 76;

function getEdges(nodes) {
  const edges = [];
  nodes.forEach((node) => {
    const targets = node.type === 'choices' ? (node.config?.options || []).map((option) => ({ key: option.id, label: option.label, to: option.to })) : [];
    (node.branches || []).forEach((branch) => {
      if (node.type === 'trigger' && branch.key === 'default' && !node.config?.defaultReply) return;
      targets.push(branch);
    });
    const destinations = new Map();
    for (const target of targets) {
      if (!target.to) continue;
      const labels = destinations.get(target.to) || [];
      labels.push(target.label || target.key);
      destinations.set(target.to, labels);
    }
    destinations.forEach((labels, to) => edges.push({ from: node.id, to, label: labels.join(" / ") }));
  });
  return edges;
}

function getPositions(nodes, edges) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const rank = new Map();
  const queue = nodes.filter((node) => node.type === 'trigger').map((node) => [node.id, 0]);
  while (queue.length) {
    const [id, level] = queue.shift();
    if ((rank.get(id) ?? -1) >= level) continue;
    rank.set(id, level);
    edges.filter((edge) => edge.from === id).forEach((edge) => { if (byId.has(edge.to) && !rank.has(edge.to)) queue.push([edge.to, level + 1]); });
  }
  nodes.forEach((node) => { if (!rank.has(node.id)) rank.set(node.id, Math.max(0, ...rank.values())); });
  const columns = new Map();
  nodes.forEach((node) => { const level = rank.get(node.id); if (!columns.has(level)) columns.set(level, []); columns.get(level).push(node); });
  const result = new Map();
  columns.forEach((column, level) => column.forEach((node, index) => result.set(node.id, node.position || { x: 56 + level * (CARD_W + GAP_X), y: 82 + index * (CARD_H + GAP_Y) })));
  return result;
}

export function placeCopies(nodes, copies) {
  const positions = getPositions(nodes, getEdges(nodes));
  const bottom = Math.max(0, ...Array.from(positions.values(), point => point.y));
  return copies.map((copy, index) => ({
    ...copy,
    position: { x: copy.position?.x ?? 56, y: bottom + (index + 1) * (CARD_H + GAP_Y) },
  }));
}

export default function AutomationCanvas({ disconnected = new Set(), nodes, selectedId, onSelect, onEdit, onMoveNode, onDuplicateNode, onDeleteNode, onAddStep, search = '', issues = {} }) {
  const canvasRef = useRef(null);
  const panRef = useRef(null);
  const [menu, setMenu] = useState(null);
  const [zoom, setZoom] = useState(0.85);
  const [panning, setPanning] = useState(false);
  const query = search.trim().toLowerCase();
  const edges = useMemo(() => getEdges(nodes), [nodes]);
  const planeRef = useRef(null);
  const dragRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const layout = useMemo(() => getPositions(nodes, edges), [nodes, edges]);
  const positions = preview ? new Map(layout).set(preview.id, preview.point) : layout;
  const selectedCard = useRef(null);
  useEffect(() => {
    selectedCard.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId, search]);
  const connected = nodes.length > 1 && disconnected.size === 0 && nodes.filter(node => node.type === "trigger").length === 1;
  const visible = nodes.filter((node) => !query || `${node.title} ${nodeSummary(node)}`.toLowerCase().includes(query));
  const canvasWidth = Math.max(1100, ...[...positions.values()].map((point) => point.x + CARD_W + 100));
  const canvasHeight = Math.max(700, ...[...positions.values()].map((point) => point.y + CARD_H + 100));

  function startDrag(event, id) {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button, input, a')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      id, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      dx: (event.clientX - rect.left) / zoom, dy: (event.clientY - rect.top) / zoom,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragPoint(event, drag) {
    // The transformed plane origin already includes scrolling and the header offset.
    const rect = planeRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, (event.clientX - rect.left) / zoom - drag.dx),
      y: Math.max(0, (event.clientY - rect.top) / zoom - drag.dy),
    };
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (drag?.pointer !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    drag.moved = true;
    setPreview({ id: drag.id, point: dragPoint(event, drag) });
  }

  function endDrag(event) {
    const drag = dragRef.current;
    if (drag?.pointer !== event.pointerId) return;
    dragRef.current = null;
    setPreview(null);
    if (drag.moved && event.type === 'pointerup') onMoveNode?.(drag.id, dragPoint(event, drag));
  }

  function startPan(event) {
    if (event.button !== 0 || event.target.closest('[data-flow-node],button,aside')) return;
    panRef.current = { x: event.clientX, y: event.clientY, left: canvasRef.current.scrollLeft, top: canvasRef.current.scrollTop };
    canvasRef.current.setPointerCapture(event.pointerId);
    setPanning(true);
  }

  function movePan(event) {
    if (!panRef.current || !canvasRef.current) return;
    canvasRef.current.scrollLeft = panRef.current.left - (event.clientX - panRef.current.x);
    canvasRef.current.scrollTop = panRef.current.top - (event.clientY - panRef.current.y);
  }

  function stopPan() {
    panRef.current = null;
    setPanning(false);
  }

  return <div className="relative h-full min-h-0 overflow-hidden">
    <div ref={canvasRef} onClick={() => setMenu(null)} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan} className={`yc-scroll relative h-full min-h-0 overflow-auto bg-[#f5f4ef] ${panning ? 'cursor-grabbing select-none' : 'cursor-grab'}`} aria-label="Automation node workspace">
    <div className="sticky left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border bg-card/95 px-3 py-1.5 text-[11px] text-muted-foreground shadow-sm"><Circle className={connected ? "h-2 w-2 fill-emerald-500 text-emerald-500" : "h-2 w-2 fill-red-600 text-red-600"}/> {connected ? "Connected workflow" : disconnected.size ? `${disconnected.size} disconnected` : "Incomplete workflow"} <span>·</span>{nodes.length} nodes <span>·</span>{edges.length} connections <span className="hidden sm:inline">· Drag nodes; right-click for step details</span></div>
    <div className="relative origin-top-left" style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}>
      <div ref={planeRef} data-flow-plane className="absolute left-0 top-0 origin-top-left" style={{ width: canvasWidth, height: canvasHeight, transform: `scale(${zoom})` }}>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width={canvasWidth} height={canvasHeight} aria-hidden="true">
        <defs><marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill="#9da39f"/></marker></defs>
        {edges.map((edge, index) => {
          const from = positions.get(edge.from); const to = positions.get(edge.to); if (!from || !to) return null;
          const x1 = from.x + CARD_W; const y1 = from.y + CARD_H / 2; const x2 = to.x; const y2 = to.y + CARD_H / 2;
          const bend = Math.max(60, Math.abs(x2 - x1) * 0.48);
          const path = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
          return <g key={`${edge.from}-${edge.to}-${index}`}><path d={path} fill="none" stroke="#9da39f" strokeWidth="2" markerEnd="url(#flow-arrow)"/><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 8} textAnchor="middle" fill="#747c77" fontSize="10">{edge.label}</text></g>;
        })}
      </svg>
      {visible.map((node) => {
        const meta = NODE_TYPES[node.type] || NODE_TYPES.message; const tone = NODE_TONES[node.type] || NODE_TONES.message; const Icon = meta.icon; const point = positions.get(node.id) || { x: 24, y: 24 };
        const nodeEdges = edges.filter((edge) => edge.from === node.id);
        return <article data-flow-node ref={selectedId === node.id ? selectedCard : null}
          onPointerDown={(event) => startDrag(event, node.id)}
          onPointerMove={moveDrag} onPointerUp={endDrag}
          onPointerCancel={endDrag} onLostPointerCapture={endDrag}
          onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); onSelect(node.id); setMenu({ node, x: event.clientX, y: event.clientY }); }} onClick={() => onSelect(node.id)} style={{ left: point.x, top: point.y, width: CARD_W, minHeight: CARD_H }} className={`absolute touch-none select-none active:z-20 z-10 cursor-grab rounded-xl border bg-card p-4 text-left shadow-sm transition-shadow active:cursor-grabbing hover:shadow-md ${disconnected.has(node.id) ? 'border-red-600 ring-2 ring-red-300' : selectedId === node.id ? 'border-primary ring-2 ring-primary/25' : 'border-border'}`}>
          <div className="flex items-start gap-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone.iconWrap}`}><Icon className="h-4 w-4"/></span><span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{meta.label}</span>{disconnected.has(node.id) ? <span className="text-[10px] font-semibold text-red-700">Disconnected</span> : issues[node.id] > 0 && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-900">{issues[node.id]} issues</span>}</span><span className="mt-1 block line-clamp-2 text-[13px] font-semibold">{node.title}</span></span><button type="button" aria-label={`Details and actions for ${node.title}`} onClick={(event) => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); onSelect(node.id); setMenu({ node, x: rect.right, y: rect.bottom }); }} className="rounded-md p-1 text-muted-foreground hover:bg-secondary"><MoreHorizontal className="h-4 w-4"/></button></div>
          <p className="mt-3 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{nodeSummary(node)}</p>
          <div className="mt-3 flex items-center justify-between border-t pt-2"><span className="truncate text-[9px] text-muted-foreground">{nodeEdges.length ? nodeEdges.map((edge) => edge.label).join(' · ') : 'No outgoing connection'}</span>{['trigger', 'message'].includes(node.type) && onEdit ?
            <button type="button" className="ml-2 inline-flex shrink-0 items-center gap-1 rounded px-1 text-[11px] font-medium text-primary hover:bg-secondary"
              onClick={event => { event.stopPropagation(); setMenu(null); onEdit(node.id); }}>
              <Pencil size={12} />{node.type === 'trigger' ? 'Edit phrases' : 'Edit message'}
            </button> : <span className="font-mono text-[9px] text-muted-foreground">{node.id}</span>}</div>
        </article>;
      })}
      {visible.length === 0 && <div className="absolute left-10 top-24 rounded-xl border border-dashed bg-card p-8 text-sm text-muted-foreground">No steps match this search.</div>}
      </div>
    </div>
    </div>
    <div className="absolute bottom-4 left-4 z-20 flex w-max items-center gap-1 rounded-xl border bg-card/95 p-1 shadow-lg"><button onClick={() => setZoom((value) => Math.max(0.35, +(value - 0.1).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-secondary" aria-label="Zoom out"><Minus className="h-4 w-4"/></button><span className="w-10 shrink-0 text-center text-[11px] tabular-nums">{Math.round(zoom * 100)}%</span><button onClick={() => setZoom((value) => Math.min(1.5, +(value + 0.1).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-secondary" aria-label="Zoom in"><ZoomIn className="h-4 w-4"/></button><button onClick={() => { setZoom(0.85); canvasRef.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' }); }} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-secondary" aria-label="Fit workflow"><Maximize className="h-4 w-4"/></button></div>
    {menu && <><button className="fixed inset-0 z-40 cursor-default" aria-label="Close step menu" onClick={() => setMenu(null)}/><aside style={{ left: Math.min(menu.x, window.innerWidth - 300), top: Math.min(menu.y, window.innerHeight - 390) }} className="fixed z-50 w-72 rounded-xl border bg-card p-3 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-primary">Step details</p><h3 className="mt-1 text-sm font-semibold">{menu.node.title}</h3><p className="mt-1 text-xs text-muted-foreground">{metaLabel(menu.node.type)} · {menu.node.id}</p></div><button className="rounded p-1 hover:bg-secondary" onClick={() => setMenu(null)} aria-label="Close"><X className="h-4 w-4"/></button></div><div className="mt-3 rounded-lg bg-secondary/70 p-2.5"><p className="text-[10px] font-semibold text-muted-foreground">CONFIGURATION</p><p className="mt-1 break-words text-xs">{nodeSummary(menu.node)}</p><p className="mt-2 text-[10px] text-muted-foreground">{(menu.node.branches || []).length + (menu.node.config?.options || []).length} branch/choice outputs</p></div><div className="mt-2 flex flex-wrap gap-1.5"><button onClick={() => { onAddStep?.('message', menu.node.id); setMenu(null); }} className="rounded-md border px-2 py-1.5 text-[10px] hover:bg-secondary"><Plus className="mr-1 inline h-3 w-3"/>Add message</button><button onClick={() => { onDuplicateNode?.(menu.node.id); setMenu(null); }} className="rounded-md border px-2 py-1.5 text-[10px] hover:bg-secondary"><Copy className="mr-1 inline h-3 w-3"/>Duplicate</button>{menu.node.type !== 'trigger' && <button onClick={() => { if ((!menu.node.config.forkId && menu.node.type !== "fork") || window.confirm("Delete the entire parallel group?")) onDeleteNode?.(menu.node.id); setMenu(null); }} className="rounded-md border px-2 py-1.5 text-[10px] text-rose-700 hover:bg-rose-50"><Trash2 className="mr-1 inline h-3 w-3"/>Delete</button>}</div></aside></>}
  </div>;
}

function metaLabel(type) { return NODE_TYPES[type]?.label || 'Workflow step'; }

