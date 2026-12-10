import { Analysis, FloorPlan, Vec2, makeOpening, nearestWall, newId, snapPoint, dist } from '@archiverse/geometry';
import { Dispatch, useEffect, useRef, useState } from 'react';
import type { Action } from '../../state/planStore';

export type Tool = 'wall' | 'door' | 'window' | 'erase';
const S = 40, OX = 34, OY = 34;
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

interface Props { plan: FloorPlan; analysis: Analysis; tool: Tool; dispatch: Dispatch<Action> }

export function Editor2D({ plan, analysis, tool, dispatch }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<Vec2 | null>(null);
  const [mouse, setMouse] = useState<Vec2 | null>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });

  useEffect(() => {
    const c = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDraft(null);
    addEventListener('keydown', esc);
    return () => { ro.disconnect(); removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => setDraft(null), [tool]);

  const toWorld = (e: React.PointerEvent): Vec2 => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left - OX) / S, (e.clientY - r.top - OY) / S];
  };

  useEffect(() => {
    const c = ref.current!, d = devicePixelRatio || 1;
    c.width = size.w * d; c.height = size.h * d;
    const x = c.getContext('2d')!;
    x.setTransform(d, 0, 0, d, 0, 0);
    const P = (p: Vec2): [number, number] => [OX + p[0] * S, OY + p[1] * S];
    x.clearRect(0, 0, size.w, size.h);
    // grade
    x.lineWidth = 1;
    for (let i = 0; i * S + OX < size.w; i++) { x.strokeStyle = css(i % 5 ? '--line' : '--mute'); x.globalAlpha = i % 5 ? 0.45 : 0.7; x.beginPath(); x.moveTo(OX + i * S, 0); x.lineTo(OX + i * S, size.h); x.stroke(); }
    for (let i = 0; i * S + OY < size.h; i++) { x.strokeStyle = css(i % 5 ? '--line' : '--mute'); x.globalAlpha = i % 5 ? 0.45 : 0.7; x.beginPath(); x.moveTo(0, OY + i * S); x.lineTo(size.w, OY + i * S); x.stroke(); }
    x.globalAlpha = 1;
    // cômodos (área interna)
    for (const r of analysis.rooms) {
      x.fillStyle = css('--accent'); x.globalAlpha = 0.12;
      x.beginPath(); r.interior.forEach((p, i) => (i ? x.lineTo(...P(p)) : x.moveTo(...P(p)))); x.closePath(); x.fill();
      x.globalAlpha = 1; x.fillStyle = css('--ink'); x.font = '12px system-ui,sans-serif'; x.textAlign = 'center';
      x.fillText(`${r.interiorArea.toFixed(2)} m²`, ...P(r.centroid));
    }
    // paredes (contornos esquadrejados)
    x.fillStyle = css('--wall');
    for (const s of analysis.solids) { x.beginPath(); s.footprint.forEach((p, i) => (i ? x.lineTo(...P(p)) : x.moveTo(...P(p)))); x.closePath(); x.fill(); }
    // aberturas
    for (const o of analysis.openings) {
      const [cx, cy] = P(o.center), hw = (o.width * S) / 2, t = o.thickness * S;
      const ang = Math.atan2(o.dir[1], o.dir[0]);
      x.save(); x.translate(cx, cy); x.rotate(ang);
      x.fillStyle = css('--bg'); x.fillRect(-hw, -t / 2 - 1, hw * 2, t + 2);
      x.strokeStyle = o.valid ? css('--accent') : '#e00'; x.lineWidth = 1.5;
      if (o.type === 'window') { x.beginPath(); x.moveTo(-hw, -t / 4); x.lineTo(hw, -t / 4); x.moveTo(-hw, t / 4); x.lineTo(hw, t / 4); x.stroke(); }
      else { x.beginPath(); x.moveTo(-hw, 0); x.lineTo(-hw, o.width * S); x.stroke(); x.beginPath(); x.arc(-hw, 0, o.width * S, 0, Math.PI / 2); x.stroke(); }
      x.restore();
    }
    // cotas
    x.fillStyle = css('--mute'); x.font = '11px system-ui,sans-serif'; x.textAlign = 'left';
    for (const w of plan.walls) x.fillText(dist(w.a, w.b).toFixed(2), OX + ((w.a[0] + w.b[0]) / 2) * S + 6, OY + ((w.a[1] + w.b[1]) / 2) * S - 8);
    // parede em desenho
    if (draft && mouse) {
      x.strokeStyle = css('--accent'); x.globalAlpha = 0.6; x.lineWidth = 0.15 * S;
      x.beginPath(); x.moveTo(...P(draft)); x.lineTo(...P(mouse)); x.stroke(); x.globalAlpha = 1;
      x.fillStyle = css('--accent'); x.fillText(`${dist(draft, mouse).toFixed(2)} m`, ...P([(draft[0] + mouse[0]) / 2, (draft[1] + mouse[1]) / 2 - 0.25]));
    }
    if (mouse && tool === 'wall') { x.fillStyle = css('--accent'); x.beginPath(); x.arc(...P(mouse), 4, 0, 7); x.fill(); }
  }, [plan, analysis, tool, draft, mouse, size]);

  const onDown = (e: React.PointerEvent) => {
    const p = toWorld(e);
    if (tool === 'wall') {
      const q = snapPoint(plan, p);
      if (!draft) return setDraft(q);
      if (dist(draft, q) < 0.2) return;
      const t = plan.walls[0]?.thickness ?? 0.15, h = plan.walls[0]?.height ?? 2.8;
      dispatch({ type: 'addWall', wall: { id: newId('w'), a: [draft[0], draft[1]], b: [q[0], q[1]], thickness: t, height: h } });
      setDraft(q);
    } else if (tool === 'door' || tool === 'window') {
      const hit = nearestWall(plan, p);
      if (hit) dispatch({ type: 'addOpening', opening: makeOpening(hit.wall, hit.offset, tool) });
    } else {
      const o = analysis.openings.find((q) => dist(q.center, p) < q.width / 2);
      if (o) return dispatch({ type: 'removeOpening', id: o.id });
      const hit = nearestWall(plan, p);
      if (hit) dispatch({ type: 'removeWall', id: hit.wall.id });
    }
  };

  return (
    <canvas
      ref={ref}
      aria-label="Editor de planta 2D"
      onPointerMove={(e) => setMouse(tool === 'wall' ? snapPoint(plan, toWorld(e)) : toWorld(e))}
      onPointerLeave={() => setMouse(null)}
      onPointerDown={onDown}
      onDoubleClick={() => setDraft(null)}
    />
  );
}
