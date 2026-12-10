import { FloorPlan, FloorPlanSchema, analyzeFloorPlan, emptyPlan } from '@archiverse/geometry';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Editor2D, Tool } from './modules/editor-2d/Editor2D';
import { Home } from './modules/projects/Home';
import { Viewer3D } from './modules/viewer-3d/Viewer3D';
import { VersionMeta, api } from './services/api';
import { initialState, reducer } from './state/planStore';

const LOCAL_KEY = 'archiverse:local-plan';
type Target = { kind: 'local' } | { kind: 'cloud'; id: string };

function loadLocal(): FloorPlan {
  try { const r = FloorPlanSchema.safeParse(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null')); if (r.success) return r.data; } catch { /* ignore */ }
  return emptyPlan();
}

function Editor({ target, onExit }: { target: Target; onExit: () => void }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(target.kind === 'local' ? loadLocal() : emptyPlan()));
  const [tool, setTool] = useState<Tool>('wall');
  const [ceiling, setCeiling] = useState(false);
  const [status, setStatus] = useState('');
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  const [rw, setRw] = useState(5), [rd, setRd] = useState(4);
  const ready = useRef(target.kind === 'local');

  useEffect(() => {
    if (target.kind !== 'cloud') return;
    api.get(target.id).then((r) => { dispatch({ type: 'load', plan: r.project.plan }); ready.current = true; }).catch((e) => setStatus(e.message));
  }, [target]);

  // Salvamento automático (debounce)
  useEffect(() => {
    if (!ready.current || !state.dirty) return;
    setStatus('Salvando…');
    const h = setTimeout(async () => {
      try {
        if (target.kind === 'local') localStorage.setItem(LOCAL_KEY, JSON.stringify(state.plan));
        else await api.save(target.id, state.plan);
        setStatus('Salvo');
      } catch (e) { setStatus(`Falha ao salvar: ${(e as Error).message}`); }
    }, 1200);
    return () => clearTimeout(h);
  }, [state.plan, state.dirty, target]);

  const analysis = useMemo(() => analyzeFloorPlan(state.plan), [state.plan]);
  const totalArea = analysis.rooms.reduce((s, r) => s + r.interiorArea, 0);
  const errors = analysis.issues.filter((i) => i.severity === 'error');
  const w0 = state.plan.walls[0];

  return (
    <div className="editor">
      <header>
        <button onClick={onExit}>← Início</button>
        <div className="grp" role="group" aria-label="Ferramentas">
          {(['wall', 'door', 'window', 'erase'] as Tool[]).map((t) => (
            <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>{{ wall: 'Parede', door: 'Porta', window: 'Janela', erase: 'Apagar' }[t]}</button>
          ))}
          <button onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length}>Desfazer</button>
        </div>
        <div className="grp">
          <label>Larg.<input type="number" min={1} step={0.5} value={rw} onChange={(e) => setRw(+e.target.value)} />m</label>
          <label>Prof.<input type="number" min={1} step={0.5} value={rd} onChange={(e) => setRd(+e.target.value)} />m</label>
          <button onClick={() => dispatch({ type: 'room', w: Math.max(1, rw), d: Math.max(1, rd) })}>Gerar cômodo</button>
        </div>
        <div className="grp">
          <label>Altura<input type="number" min={2} max={4} step={0.1} value={w0?.height ?? 2.8} onChange={(e) => dispatch({ type: 'dims', height: +e.target.value })} />m</label>
          <label>Espessura<input type="number" min={0.08} max={0.4} step={0.01} value={w0?.thickness ?? 0.15} onChange={(e) => dispatch({ type: 'dims', thickness: +e.target.value })} />m</label>
          <button aria-pressed={ceiling} onClick={() => setCeiling(!ceiling)}>Teto</button>
          <button onClick={() => dispatch({ type: 'clear' })}>Limpar</button>
        </div>
        {target.kind === 'cloud' && (
          <div className="grp">
            <button onClick={async () => { await api.snapshot(target.id, prompt('Nota da versão (opcional)') ?? undefined); setStatus('Versão criada'); }}>Salvar versão</button>
            <button onClick={async () => setVersions((await api.versions(target.id)).versions)}>Histórico</button>
          </div>
        )}
        <span className="mute" aria-live="polite">{status}</span>
      </header>
      <main>
        <section className="pane"><Editor2D plan={state.plan} analysis={analysis} tool={tool} dispatch={dispatch} />
          <div className="stat">{analysis.rooms.length} cômodo(s) · área útil {totalArea.toFixed(2)} m² · {state.plan.walls.length} paredes
            {errors.length > 0 && <span className="err"> · {errors[0].message}{errors.length > 1 && ` (+${errors.length - 1})`}</span>}</div>
        </section>
        <section className="pane"><Viewer3D analysis={analysis} ceiling={ceiling} /></section>
      </main>
      {versions && target.kind === 'cloud' && (
        <aside className="modal" role="dialog" aria-label="Histórico de versões">
          <div className="card">
            <h2>Histórico</h2>
            <ul className="list">{versions.map((v) => (
              <li key={v.number}><span>v{v.number}{v.note ? ` · ${v.note}` : v.auto ? ' · automática' : ''}</span><span className="mute">{new Date(v.createdAt).toLocaleString('pt-BR')}</span>
                <button onClick={async () => { const r = await api.restore(target.id, v.number); dispatch({ type: 'load', plan: r.project.plan }); setVersions(null); setStatus(`Restaurada v${v.number}`); }}>Restaurar</button></li>))}</ul>
            <button onClick={() => setVersions(null)}>Fechar</button>
          </div>
        </aside>
      )}
      <footer>Saída conceitual e preliminar; não substitui projeto executivo nem análise de profissional habilitado.</footer>
    </div>
  );
}

export function App() {
  const [target, setTarget] = useState<Target | null>(null);
  return target
    ? <Editor key={target.kind === 'cloud' ? target.id : 'local'} target={target} onExit={() => setTarget(null)} />
    : <Home onOpen={(id) => setTarget({ kind: 'cloud', id })} onLocal={() => setTarget({ kind: 'local' })} />;
}
