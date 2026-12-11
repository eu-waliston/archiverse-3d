import { FURNITURE, Floor, OBJECT_KINDS, PlanObject, analyzeFloorPlan, migratePlan, emptyPlan } from '@archiverse/geometry';
import { Suspense, lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Editor2D, Selection, Tool } from './modules/editor-2d/Editor2D';
import { Inspector } from './modules/editor-2d/Inspector';
import { NumInput } from './modules/editor-2d/NumInput';
import { Home } from './modules/projects/Home';
import { ApiError, VersionMeta, api } from './services/api';
import { activeFloor, initialState, reducer } from './state/planStore';

const Viewer3D = lazy(() => import('./modules/viewer-3d/Viewer3D').then((m) => ({ default: m.Viewer3D })));
const LOCAL_KEY = 'archiverse:local-plan';
type Target = { kind: 'local' } | { kind: 'cloud'; id: string };
const TOOLS: [Tool, string][] = [['select', 'Selecionar'], ['wall', 'Parede'], ['door', 'Porta'], ['window', 'Janela'], ['furniture', 'Móvel'], ['erase', 'Apagar']];

function loadLocal() {
  try { return migratePlan(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null')); } catch { return emptyPlan(); }
}
function download(url: string, name: string) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');

function Editor({ target, onExit }: { target: Target; onExit: () => void }) {
  const isLocal = target.kind === 'local';
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(isLocal ? loadLocal() : emptyPlan()));
  const [tool, setTool] = useState<Tool>('select');
  const [kind, setKind] = useState<PlanObject['kind']>('bed');
  const [selection, setSelection] = useState<Selection>(null);
  const [ceiling, setCeiling] = useState(false);
  const [status, setStatus] = useState('');
  const [conflict, setConflict] = useState<number | null>(null);
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  const [rw, setRw] = useState(5), [rd, setRd] = useState(4);
  const [name, setName] = useState('');
  const [loaded, setLoaded] = useState(isLocal); // nuvem: o editor só aparece depois de carregar (evita editar e ser sobrescrito pelo load)
  const ready = useRef(isLocal);
  const latest = useRef(state); latest.current = state;
  const saving = useRef(false);
  const conflictRef = useRef<number | null>(null); conflictRef.current = conflict;
  const cap2d = useRef<(() => string) | null>(null), cap3d = useRef<(() => string) | null>(null);

  const load = useCallback(async () => {
    if (target.kind !== 'cloud') return;
    const r = await api.get(target.id);
    dispatch({ type: 'load', plan: r.project.plan, revision: r.project.revision });
    setName(r.project.name); ready.current = true; setLoaded(true); setConflict(null); setStatus('');
  }, [target]);
  useEffect(() => { load().catch((e: Error) => setStatus(e.message)); }, [load]);

  // ---- salvamento: serializado (um por vez), com detecção de conflito ----
  const flush = useCallback(async () => {
    const s = latest.current;
    if (saving.current || !ready.current || !s.dirty || conflictRef.current !== null) return;
    saving.current = true; setStatus('Salvando…');
    try {
      if (target.kind === 'local') localStorage.setItem(LOCAL_KEY, JSON.stringify(s.plan));
      const rev = target.kind === 'cloud' ? (await api.save(target.id, s.plan, s.revision)).project.revision : 0;
      dispatch({ type: 'saved', plan: s.plan, revision: rev });
      setStatus('Salvo');
    } catch (e) {
      if (e instanceof ApiError && e.isConflict) { setConflict(e.currentRevision); setStatus(''); }
      else setStatus(`Falha ao salvar: ${(e as Error).message}`);
    } finally {
      saving.current = false;
      if (latest.current.dirty && conflictRef.current === null) setTimeout(() => void flush(), 400); // editou durante o salvamento
    }
  }, [target]);

  useEffect(() => {
    if (!state.dirty || state.base) return; // não salva no meio de um arraste
    const h = setTimeout(() => void flush(), isLocal ? 0 : 1200);
    return () => clearTimeout(h);
  }, [state.plan, state.dirty, state.base, flush, isLocal]);

  // Fechar a aba antes do debounce: última tentativa com keepalive.
  useEffect(() => {
    if (target.kind !== 'cloud') return;
    const bye = () => { const s = latest.current; if (s.dirty && ready.current && conflictRef.current === null && !saving.current) api.saveOnExit(target.id, s.plan, s.revision); };
    const vis = () => document.visibilityState === 'hidden' && bye();
    addEventListener('pagehide', bye); addEventListener('beforeunload', bye); document.addEventListener('visibilitychange', vis);
    return () => { removeEventListener('pagehide', bye); removeEventListener('beforeunload', bye); document.removeEventListener('visibilitychange', vis); };
  }, [target]);

  // ---- atalhos ----
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing()) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch({ type: 'undo' }); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
        e.preventDefault();
        const { kind: k, id } = selection;
        dispatch({ type: 'floor', fn: (f) => k === 'wall' ? { ...f, walls: f.walls.filter((w) => w.id !== id), openings: f.openings.filter((o) => o.wallId !== id) }
          : k === 'opening' ? { ...f, openings: f.openings.filter((o) => o.id !== id) } : { ...f, objects: f.objects.filter((o) => o.id !== id) } });
        setSelection(null);
      } else if (e.key.toLowerCase() === 'r' && selection?.kind === 'object') {
        const id = selection.id;
        dispatch({ type: 'floor', fn: (f) => ({ ...f, objects: f.objects.map((o) => (o.id === id ? { ...o, rotation: (o.rotation + 90) % 360 } : o)) }) });
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [selection]);
  useEffect(() => setSelection(null), [state.floorId]);

  const floor = activeFloor(state);
  const views = useMemo(() => state.plan.floors.map((f: Floor) => ({ floor: f, analysis: analyzeFloorPlan(f) })), [state.plan]);
  const idx = state.plan.floors.findIndex((f) => f.id === floor.id);
  const analysis = views[idx].analysis;
  const rooms = views.flatMap((v) => v.analysis.rooms);
  const errors = analysis.issues.filter((i) => i.severity === 'error');

  if (!loaded) return (
    <div className="home">
      <button onClick={onExit}>← Início</button>
      <p className={status ? 'err' : 'mute'} role={status ? 'alert' : 'status'}>{status || 'Carregando projeto…'}</p>
    </div>
  );

  return (
    <div className="editor">
      <header>
        <button onClick={onExit}>← Início</button>
        {name && <strong>{name}</strong>}
        <div className="grp" role="group" aria-label="Ferramentas">
          {TOOLS.map(([t, l]) => <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>{l}</button>)}
          {tool === 'furniture' && <select aria-label="Tipo de móvel" value={kind} onChange={(e) => setKind(e.target.value as PlanObject['kind'])}>{OBJECT_KINDS.map((k) => <option key={k} value={k}>{FURNITURE[k].label}</option>)}</select>}
          <button onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length}>Desfazer</button>
        </div>
        <div className="grp">
          <NumInput label="Larg." value={rw} min={1} max={50} step={0.5} onCommit={setRw} />m
          <NumInput label="Prof." value={rd} min={1} max={50} step={0.5} onCommit={setRd} />m
          <button onClick={() => dispatch({ type: 'room', w: rw, d: rd })}>Gerar cômodo</button>
          <button onClick={() => dispatch({ type: 'clear' })}>Limpar pavimento</button>
          <button aria-pressed={ceiling} onClick={() => setCeiling(!ceiling)}>Teto</button>
        </div>
        <div className="grp">
          <button onClick={() => cap2d.current && download(cap2d.current(), 'planta.png')}>Exportar planta (PNG)</button>
          <button onClick={() => (cap3d.current ? download(cap3d.current(), 'modelo-3d.png') : setStatus('O 3D ainda está carregando; tente de novo em instantes.'))}>Exportar 3D (PNG)</button>
        </div>
        {target.kind === 'cloud' && (
          <div className="grp">
            <button onClick={async () => { try { await api.snapshot(target.id, prompt('Nota da versão (opcional)') ?? undefined); setStatus('Versão criada'); } catch (e) { setStatus((e as Error).message); } }}>Salvar versão</button>
            <button onClick={async () => setVersions((await api.versions(target.id)).versions)}>Histórico</button>
          </div>
        )}
        <span className="mute" aria-live="polite" data-testid="status">{status}</span>
      </header>

      <nav className="tabs" aria-label="Pavimentos">
        {state.plan.floors.map((f) => <button key={f.id} aria-pressed={f.id === floor.id} onClick={() => dispatch({ type: 'setFloor', id: f.id })}>{f.name}</button>)}
        <button onClick={() => dispatch({ type: 'addFloor' })}>+ Pavimento</button>
        {state.plan.floors.length > 1 && <button onClick={() => confirm(`Remover “${floor.name}”?`) && dispatch({ type: 'removeFloor', id: floor.id })}>Remover este</button>}
      </nav>

      {conflict !== null && (
        <div className="banner" role="alert">
          Este projeto foi alterado em outra aba ou dispositivo (revisão {conflict}). Suas alterações ainda não foram salvas.
          <button onClick={() => void load()}>Recarregar do servidor (descarta as minhas)</button>
          <button onClick={() => { dispatch({ type: 'rebase', revision: conflict }); setConflict(null); }}>Manter as minhas e sobrescrever</button>
        </div>
      )}

      <Inspector floor={floor} analysis={analysis} selection={selection} dispatch={dispatch} />

      <main>
        <section className="pane">
          <Editor2D floor={floor} analysis={analysis} below={idx > 0 ? views[idx - 1].analysis : null} tool={tool} furnitureKind={kind}
            selection={selection} setSelection={setSelection} dispatch={dispatch} captureRef={cap2d} />
          <div className="stat" data-testid="stat">
            {rooms.length} cômodo(s) · área útil {rooms.reduce((s, r) => s + r.interiorArea, 0).toFixed(2)} m² · {floor.walls.length} paredes neste pavimento
            {errors.length > 0 && <span className="err"> · {errors[0].message}{errors.length > 1 && ` (+${errors.length - 1})`}</span>}
          </div>
        </section>
        <section className="pane"><Suspense fallback={<p className="mute pad">Carregando 3D…</p>}><Viewer3D views={views} ceiling={ceiling} captureRef={cap3d} /></Suspense></section>
      </main>

      {versions && target.kind === 'cloud' && (
        <aside className="modal" role="dialog" aria-label="Histórico de versões">
          <div className="card">
            <h2>Histórico</h2>
            <ul className="list">{versions.map((v) => (
              <li key={v.number}><span>v{v.number}{v.note ? ` · ${v.note}` : v.auto ? ' · automática' : ''}</span><span className="mute">{new Date(v.createdAt).toLocaleString('pt-BR')}</span>
                <button onClick={async () => {
                  try { const r = await api.restore(target.id, v.number, state.revision); dispatch({ type: 'load', plan: r.project.plan, revision: r.project.revision }); setVersions(null); setStatus(`Restaurada v${v.number}`); }
                  catch (e) { if (e instanceof ApiError && e.isConflict) { setConflict(e.currentRevision); setVersions(null); } else setStatus((e as Error).message); }
                }}>Restaurar</button></li>))}</ul>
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
