import {
  Analysis, FLOOR_COLORS, FLOOR_MATERIALS, FURNITURE, Floor, WALL_COLORS, DEFAULT_WALL_COLOR, patchOpening, patchWall, setWallLength, wallLength,
} from '@archiverse/geometry';
import type { Dispatch } from 'react';
import type { Action } from '../../state/planStore';
import { NumInput } from './NumInput';
import type { Selection } from './Editor2D';

interface Props { floor: Floor; analysis: Analysis; selection: Selection; dispatch: Dispatch<Action> }

const Swatches = ({ value, onPick }: { value: string; onPick: (c: string) => void }) => (
  <span className="swatches" role="group" aria-label="Cor">
    {WALL_COLORS.map((c) => <button key={c} className="swatch" aria-label={`Cor ${c}`} aria-pressed={value.toLowerCase() === c} style={{ background: c }} onClick={() => onPick(c)} />)}
  </span>
);

export function Inspector({ floor, analysis, selection, dispatch }: Props) {
  const edit = (fn: (f: Floor) => Floor) => dispatch({ type: 'floor', fn });

  if (selection?.kind === 'wall') {
    const w = floor.walls.find((x) => x.id === selection.id);
    if (!w) return null;
    return (
      <div className="props" aria-label="Propriedades da parede">
        <strong>Parede</strong>
        <NumInput label="Comprimento" value={wallLength(w)} min={0.2} max={100} step={0.05} onCommit={(v) => edit((f) => setWallLength(f, w.id, v))} />m
        <NumInput label="Espessura" value={w.thickness} min={0.05} max={1} step={0.01} onCommit={(v) => edit((f) => patchWall(f, w.id, { thickness: v }))} />m
        <NumInput label="Altura" value={w.height} min={1} max={10} step={0.1} onCommit={(v) => edit((f) => patchWall(f, w.id, { height: v }))} />m
        <Swatches value={w.color ?? DEFAULT_WALL_COLOR} onPick={(c) => edit((f) => patchWall(f, w.id, { color: c }))} />
        <button onClick={() => edit((f) => ({ ...f, walls: f.walls.map((x) => ({ ...x, thickness: w.thickness, height: w.height })) }))}>Aplicar espessura e altura a todas</button>
        <button onClick={() => edit((f) => ({ ...f, walls: f.walls.filter((x) => x.id !== w.id), openings: f.openings.filter((o) => o.wallId !== w.id) }))}>Excluir</button>
      </div>
    );
  }
  if (selection?.kind === 'opening') {
    const o = floor.openings.find((x) => x.id === selection.id);
    if (!o) return null;
    const set = (p: Parameters<typeof patchOpening>[2]) => edit((f) => patchOpening(f, o.id, p));
    return (
      <div className="props" aria-label="Propriedades da abertura">
        <strong>{o.type === 'door' ? 'Porta' : 'Janela'}</strong>
        <label>Tipo<select value={o.type} onChange={(e) => { const t = e.target.value as 'door' | 'window'; set(t === 'door' ? { type: t, sill: 0, height: 2.1, width: 0.9 } : { type: t, sill: 0.9, height: 1.1, width: 1.2 }); }}><option value="door">Porta</option><option value="window">Janela</option></select></label>
        <NumInput label="Largura" value={o.width} min={0.3} max={5} step={0.05} onCommit={(v) => set({ width: v })} />m
        <NumInput label="Altura" value={o.height} min={0.3} max={5} step={0.05} onCommit={(v) => set({ height: v })} />m
        <NumInput label="Peitoril" value={o.sill} min={0} max={5} step={0.05} onCommit={(v) => set({ sill: v })} />m
        <NumInput label="Posição" value={o.offset} min={0} step={0.05} onCommit={(v) => set({ offset: v })} />m
        <button onClick={() => edit((f) => ({ ...f, openings: f.openings.filter((x) => x.id !== o.id) }))}>Excluir</button>
      </div>
    );
  }
  if (selection?.kind === 'object') {
    const o = floor.objects.find((x) => x.id === selection.id);
    if (!o) return null;
    const set = (p: Partial<typeof o>) => edit((f) => ({ ...f, objects: f.objects.map((x) => (x.id === o.id ? { ...x, ...p } : x)) }));
    return (
      <div className="props" aria-label="Propriedades do móvel">
        <strong>{FURNITURE[o.kind].label}</strong>
        <NumInput label="Larg." value={o.w} min={0.1} max={6} step={0.05} onCommit={(v) => set({ w: v })} />
        <NumInput label="Prof." value={o.d} min={0.1} max={6} step={0.05} onCommit={(v) => set({ d: v })} />
        <NumInput label="Alt." value={o.h} min={0.1} max={3} step={0.05} onCommit={(v) => set({ h: v })} />m
        <NumInput label="Giro" value={o.rotation} step={5} onCommit={(v) => set({ rotation: ((v % 360) + 360) % 360 })} />°
        <button onClick={() => set({ rotation: (o.rotation + 90) % 360 })}>Girar 90° (R)</button>
        <Swatches value={o.color ?? FURNITURE[o.kind].color} onPick={(c) => set({ color: c })} />
        <button onClick={() => edit((f) => ({ ...f, objects: f.objects.filter((x) => x.id !== o.id) }))}>Excluir</button>
      </div>
    );
  }
  return (
    <div className="props" aria-label="Propriedades do pavimento">
      <strong>{floor.name}</strong>
      <label>Piso<select value={floor.floorMaterial} onChange={(e) => edit((f) => ({ ...f, floorMaterial: e.target.value as Floor['floorMaterial'] }))}>{FLOOR_MATERIALS.map((m) => <option key={m} value={m}>{FLOOR_COLORS[m].label}</option>)}</select></label>
      {analysis.rooms.length === 0 ? <span className="mute">Feche um contorno de paredes para formar um cômodo.</span>
        : analysis.rooms.map((r, i) => <span key={r.id} className="chip">Cômodo {i + 1}: {r.interiorArea.toFixed(2)} m² úteis · {r.area.toFixed(2)} m² entre eixos</span>)}
    </div>
  );
}
