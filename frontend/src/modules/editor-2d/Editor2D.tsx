import {
  Analysis, FURNITURE, Floor, PlanObject, Vec2, dist, makeOpening, moveNode, nearestWall, newId, offsetAlong, patchOpening, snapPoint, translateWall,
} from '@archiverse/geometry';
import { Dispatch, MutableRefObject, useEffect, useRef, useState } from 'react';
import type { Action } from '../../state/planStore';

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'furniture' | 'erase';
export type Selection = { kind: 'wall' | 'opening' | 'object'; id: string } | null;
const S = 40, OX = 34, OY = 34, HANDLE = 0.22;
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const g01 = (v: number) => Math.round(v * 10) / 10;

/** Ponto dentro do retângulo girado do móvel? */
export function hitObject(o: PlanObject, p: Vec2): boolean {
  const a = (-o.rotation * Math.PI) / 180, dx = p[0] - o.x, dy = p[1] - o.y;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= o.w / 2 && Math.abs(ly) <= o.d / 2;
}

type Drag =
  | { kind: 'node'; from: Vec2 }
  | { kind: 'wall'; id: string; start: Vec2 }
  | { kind: 'opening'; id: string; wallId: string }
  | { kind: 'object'; id: string; grab: Vec2 };

interface Props {
  floor: Floor; analysis: Analysis; below: Analysis | null; tool: Tool; furnitureKind: PlanObject['kind'];
  selection: Selection; setSelection: (s: Selection) => void; dispatch: Dispatch<Action>;
  captureRef: MutableRefObject<(() => string) | null>;
}

export function Editor2D({ floor, analysis, below, tool, furnitureKind, selection, setSelection, dispatch, captureRef }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<Vec2 | null>(null);
  const [mouse, setMouse] = useState<Vec2 | null>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });

  useEffect(() => {
    const c = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDraft(null); dispatch({ type: 'cancelDrag' }); drag.current = null; } };
    addEventListener('keydown', esc);
    return () => { ro.disconnect(); removeEventListener('keydown', esc); };
  }, [dispatch]);
  useEffect(() => { setDraft(null); }, [tool, floor.id]);

  // Exportação: fundo opaco + planta
  useEffect(() => {
    captureRef.current = () => {
      const src = ref.current!, out = document.createElement('canvas');
      out.width = src.width; out.height = src.height;
      const x = out.getContext('2d')!;
      x.fillStyle = css('--bg'); x.fillRect(0, 0, out.width, out.height); x.drawImage(src, 0, 0);
      return out.toDataURL('image/png');
    };
  });

  const toWorld = (e: React.PointerEvent): Vec2 => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left - OX) / S, (e.clientY - r.top - OY) / S];
  };

  // ---------- desenho ----------
  useEffect(() => {
    const c = ref.current!, d = devicePixelRatio || 1;
    c.width = size.w * d; c.height = size.h * d;
    const x = c.getContext('2d')!;
    x.setTransform(d, 0, 0, d, 0, 0);
    const P = (p: Vec2): [number, number] => [OX + p[0] * S, OY + p[1] * S];
    const path = (pts: readonly Vec2[]) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...P(p)) : x.moveTo(...P(p)))); x.closePath(); };
    x.clearRect(0, 0, size.w, size.h);
    x.lineWidth = 1;
    for (let i = 0; i * S + OX < size.w; i++) { x.strokeStyle = css(i % 5 ? '--line' : '--mute'); x.globalAlpha = i % 5 ? 0.45 : 0.7; x.beginPath(); x.moveTo(OX + i * S, 0); x.lineTo(OX + i * S, size.h); x.stroke(); }
    for (let i = 0; i * S + OY < size.h; i++) { x.strokeStyle = css(i % 5 ? '--line' : '--mute'); x.globalAlpha = i % 5 ? 0.45 : 0.7; x.beginPath(); x.moveTo(0, OY + i * S); x.lineTo(size.w, OY + i * S); x.stroke(); }
    x.globalAlpha = 1;
    // pavimento de baixo como referência
    if (below) { x.fillStyle = css('--wall'); x.globalAlpha = 0.13; for (const s of below.solids) { path(s.footprint); x.fill(); } x.globalAlpha = 1; }
    // cômodos (com furos)
    for (const r of analysis.rooms) {
      x.fillStyle = css('--accent'); x.globalAlpha = 0.12;
      x.beginPath();
      for (const ring of [r.interior, ...r.holes]) ring.forEach((p, i) => (i ? x.lineTo(...P(p)) : x.moveTo(...P(p))));
      x.fill('evenodd'); x.globalAlpha = 1;
      x.fillStyle = css('--ink'); x.font = '12px system-ui,sans-serif'; x.textAlign = 'center';
      x.fillText(`${r.interiorArea.toFixed(2)} m²`, ...P(r.centroid));
    }
    // paredes
    const selWall = selection?.kind === 'wall' ? selection.id : null;
    for (const s of analysis.solids) {
      x.fillStyle = css('--wall'); path(s.footprint); x.fill();
      if (s.wallId === selWall) { x.strokeStyle = css('--accent'); x.lineWidth = 2; x.stroke(); }
    }
    // aberturas
    for (const o of analysis.openings) {
      const [cx, cy] = P(o.center), hw = (o.width * S) / 2, t = o.thickness * S;
      x.save(); x.translate(cx, cy); x.rotate(Math.atan2(o.dir[1], o.dir[0]));
      x.fillStyle = css('--bg'); x.fillRect(-hw, -t / 2 - 1, hw * 2, t + 2);
      x.strokeStyle = !o.valid ? '#e00' : selection?.id === o.id ? css('--ink') : css('--accent'); x.lineWidth = selection?.id === o.id ? 3 : 1.5;
      if (o.type === 'window') { x.beginPath(); x.moveTo(-hw, -t / 4); x.lineTo(hw, -t / 4); x.moveTo(-hw, t / 4); x.lineTo(hw, t / 4); x.stroke(); }
      else { x.beginPath(); x.moveTo(-hw, 0); x.lineTo(-hw, o.width * S); x.stroke(); x.beginPath(); x.arc(-hw, 0, o.width * S, 0, Math.PI / 2); x.stroke(); }
      x.restore();
    }
    // móveis
    for (const o of floor.objects) {
      x.save(); x.translate(...P([o.x, o.y])); x.rotate((o.rotation * Math.PI) / 180);
      x.fillStyle = o.color ?? FURNITURE[o.kind].color; x.globalAlpha = 0.85;
      x.fillRect((-o.w * S) / 2, (-o.d * S) / 2, o.w * S, o.d * S); x.globalAlpha = 1;
      x.strokeStyle = selection?.id === o.id ? css('--accent') : css('--ink'); x.lineWidth = selection?.id === o.id ? 2.5 : 1;
      x.strokeRect((-o.w * S) / 2, (-o.d * S) / 2, o.w * S, o.d * S);
      x.fillStyle = css('--ink'); x.font = '10px system-ui,sans-serif'; x.textAlign = 'center';
      if (o.w * S > 40) x.fillText(FURNITURE[o.kind].label, 0, 3);
      x.restore();
    }
    // cotas
    x.fillStyle = css('--mute'); x.font = '11px system-ui,sans-serif'; x.textAlign = 'left';
    for (const w of floor.walls) x.fillText(dist(w.a, w.b).toFixed(2), OX + ((w.a[0] + w.b[0]) / 2) * S + 6, OY + ((w.a[1] + w.b[1]) / 2) * S - 8);
    // alças da parede selecionada
    if (selWall) {
      const w = floor.walls.find((q) => q.id === selWall);
      if (w) for (const p of [w.a, w.b]) { x.fillStyle = css('--bg'); x.strokeStyle = css('--accent'); x.lineWidth = 2; x.beginPath(); x.arc(...P(p), 6, 0, 7); x.fill(); x.stroke(); }
    }
    // parede em desenho
    if (draft && mouse) {
      x.strokeStyle = css('--accent'); x.globalAlpha = 0.6; x.lineWidth = (floor.walls[0]?.thickness ?? 0.15) * S;
      x.beginPath(); x.moveTo(...P(draft)); x.lineTo(...P(mouse)); x.stroke(); x.globalAlpha = 1;
      x.fillStyle = css('--accent'); x.fillText(`${dist(draft, mouse).toFixed(2)} m`, ...P([(draft[0] + mouse[0]) / 2, (draft[1] + mouse[1]) / 2 - 0.25]));
    }
    if (mouse && tool === 'wall') { x.fillStyle = css('--accent'); x.beginPath(); x.arc(...P(mouse), 4, 0, 7); x.fill(); }
    if (mouse && tool === 'furniture') { const f = FURNITURE[furnitureKind]; x.strokeStyle = css('--accent'); x.setLineDash([4, 3]); x.strokeRect(OX + (mouse[0] - f.w / 2) * S, OY + (mouse[1] - f.d / 2) * S, f.w * S, f.d * S); x.setLineDash([]); }
  }, [floor, analysis, below, tool, furnitureKind, selection, draft, mouse, size]);

  // ---------- interação ----------
  const pick = (p: Vec2): { sel: Selection; drag: Drag | null } => {
    for (const o of [...floor.objects].reverse()) if (hitObject(o, p)) return { sel: { kind: 'object', id: o.id }, drag: { kind: 'object', id: o.id, grab: [p[0] - o.x, p[1] - o.y] } };
    for (const w of floor.walls) for (const e of [w.a, w.b]) if (dist(e, p) < HANDLE) return { sel: { kind: 'wall', id: w.id }, drag: { kind: 'node', from: [e[0], e[1]] } };
    const op = analysis.openings.find((o) => Math.abs((p[0] - o.center[0]) * o.dir[0] + (p[1] - o.center[1]) * o.dir[1]) <= o.width / 2 && Math.abs(-(p[0] - o.center[0]) * o.dir[1] + (p[1] - o.center[1]) * o.dir[0]) <= o.thickness / 2 + 0.1);
    if (op) { const src = floor.openings.find((o) => o.id === op.id)!; return { sel: { kind: 'opening', id: op.id }, drag: { kind: 'opening', id: op.id, wallId: src.wallId } }; }
    const hit = nearestWall(floor, p, 0.25);
    if (hit) return { sel: { kind: 'wall', id: hit.wall.id }, drag: { kind: 'wall', id: hit.wall.id, start: p } };
    return { sel: null, drag: null };
  };

  const onDown = (e: React.PointerEvent) => {
    const p = toWorld(e);
    if (tool === 'select') {
      const { sel, drag: d } = pick(p);
      setSelection(sel); drag.current = d;
      if (d) (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } else if (tool === 'wall') {
      const q = snapPoint(floor, p);
      if (!draft) return setDraft(q);
      if (dist(draft, q) < 0.2) return;
      const ref0 = floor.walls[0];
      const wall = { id: newId('w'), a: [draft[0], draft[1]] as [number, number], b: [q[0], q[1]] as [number, number], thickness: ref0?.thickness ?? 0.15, height: ref0?.height ?? 2.8 };
      dispatch({ type: 'floor', fn: (f) => ({ ...f, walls: [...f.walls, wall] }) });
      setDraft(q);
    } else if (tool === 'door' || tool === 'window') {
      const hit = nearestWall(floor, p);
      if (hit) { const o = makeOpening(hit.wall, hit.offset, tool); dispatch({ type: 'floor', fn: (f) => ({ ...f, openings: [...f.openings, o] }) }); setSelection({ kind: 'opening', id: o.id }); }
    } else if (tool === 'furniture') {
      const k = FURNITURE[furnitureKind];
      const o: PlanObject = { id: newId('m'), kind: furnitureKind, x: g01(p[0]), y: g01(p[1]), rotation: 0, w: k.w, d: k.d, h: k.h };
      dispatch({ type: 'floor', fn: (f) => ({ ...f, objects: [...f.objects, o] }) });
      setSelection({ kind: 'object', id: o.id });
    } else {
      const obj = [...floor.objects].reverse().find((o) => hitObject(o, p));
      if (obj) return dispatch({ type: 'floor', fn: (f) => ({ ...f, objects: f.objects.filter((o) => o.id !== obj.id) }) });
      const op = analysis.openings.find((o) => dist(o.center, p) < o.width / 2);
      if (op) return dispatch({ type: 'floor', fn: (f) => ({ ...f, openings: f.openings.filter((o) => o.id !== op.id) }) });
      const hit = nearestWall(floor, p);
      if (hit) dispatch({ type: 'floor', fn: (f) => ({ ...f, walls: f.walls.filter((w) => w.id !== hit.wall.id), openings: f.openings.filter((o) => o.wallId !== hit.wall.id) }) });
      setSelection(null);
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const p = toWorld(e);
    setMouse(tool === 'wall' ? snapPoint(floor, p) : p);
    const d = drag.current;
    if (!d || !(e.buttons & 1)) return;
    if (d.kind === 'node') {
      // encaixa em outras extremidades, ignorando as que estão sendo arrastadas
      const others = { ...floor, walls: floor.walls.filter((w) => dist(w.a, d.from) > 0.002 && dist(w.b, d.from) > 0.002) };
      const to = snapPoint(others, p);
      dispatch({ type: 'drag', fn: (f) => moveNode(f, d.from, to) });
    } else if (d.kind === 'wall') {
      const delta: Vec2 = [g01(p[0] - d.start[0]), g01(p[1] - d.start[1])];
      dispatch({ type: 'drag', fn: (f) => translateWall(f, d.id, delta) });
    } else if (d.kind === 'opening') {
      dispatch({ type: 'drag', fn: (f) => { const w = f.walls.find((q) => q.id === d.wallId); return w ? patchOpening(f, d.id, { offset: +offsetAlong(w, p).toFixed(2) }) : f; } });
    } else {
      const x = g01(p[0] - d.grab[0]), y = g01(p[1] - d.grab[1]);
      dispatch({ type: 'drag', fn: (f) => ({ ...f, objects: f.objects.map((o) => (o.id === d.id ? { ...o, x, y } : o)) }) });
    }
  };
  const onUp = () => { if (drag.current) { dispatch({ type: 'endDrag' }); drag.current = null; } };

  return (
    <canvas ref={ref} aria-label="Editor de planta 2D" style={{ touchAction: 'none', cursor: tool === 'select' ? 'default' : 'crosshair' }}
      onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setMouse(null)} onPointerDown={onDown} onDoubleClick={() => setDraft(null)} />
  );
}
