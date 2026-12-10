import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ProjectMeta, api, token } from '../../services/api';

interface Props { onOpen: (id: string) => void; onLocal: () => void }

export function Home({ onOpen, onLocal }: Props) {
  const [authed, setAuthed] = useState(!!token.get());
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [err, setErr] = useState('');
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [name, setName] = useState('');

  const refresh = useCallback(() => api.list().then((r) => setProjects(r.projects)).catch((e) => { setErr(e.message); if (/Token|Autentica/.test(e.message)) { token.set(null); setAuthed(false); } }), []);
  useEffect(() => { if (authed) refresh(); }, [authed, refresh]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr('');
    const f = new FormData(e.currentTarget);
    try {
      const r = mode === 'login'
        ? await api.login(String(f.get('email')), String(f.get('password')))
        : await api.register(String(f.get('name')), String(f.get('email')), String(f.get('password')));
      token.set(r.token); setAuthed(true);
    } catch (x) { setErr((x as Error).message); }
  };

  if (!authed) return (
    <div className="home">
      <h1>ArchiVerse 3D</h1>
      <p className="mute">Desenhe a planta em 2D e veja a casa em 3D.</p>
      <form onSubmit={submit} className="card">
        {mode === 'register' && <label>Nome<input name="name" required /></label>}
        <label>E-mail<input name="email" type="email" required /></label>
        <label>Senha<input name="password" type="password" minLength={mode === 'register' ? 8 : 1} required /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="primary">{mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
        <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Criar uma conta' : 'Já tenho conta'}</button>
      </form>
      <button onClick={onLocal}>Abrir editor sem conta (salva só neste navegador)</button>
    </div>
  );

  return (
    <div className="home">
      <h1>Seus projetos</h1>
      <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const r = await api.create(name.trim()); onOpen(r.project.id); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do novo projeto" />
        <button className="primary">Criar projeto</button>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
      {projects.length === 0 && <p className="mute">Nenhum projeto ainda. Crie o primeiro acima.</p>}
      <ul className="list">
        {projects.map((p) => (
          <li key={p.id}>
            <button className="link" onClick={() => onOpen(p.id)}>{p.name}</button>
            <span className="mute">{new Date(p.updatedAt).toLocaleString('pt-BR')}</span>
            <button onClick={async () => { const n = prompt('Novo nome', p.name); if (n?.trim()) { await api.rename(p.id, n.trim()); refresh(); } }}>Renomear</button>
            <button onClick={async () => { await api.duplicate(p.id); refresh(); }}>Duplicar</button>
            <button onClick={async () => { if (confirm(`Excluir “${p.name}”?`)) { await api.remove(p.id); refresh(); } }}>Excluir</button>
          </li>
        ))}
      </ul>
      <button onClick={() => { token.set(null); setAuthed(false); }}>Sair</button>
    </div>
  );
}
