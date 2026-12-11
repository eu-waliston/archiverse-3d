import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ProjectMeta, User, api } from '../../services/api';

interface Props { onOpen: (id: string) => void; onLocal: () => void }

export function Home({ onOpen, onLocal }: Props) {
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = verificando sessão
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [err, setErr] = useState('');
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [name, setName] = useState('');

  useEffect(() => { api.me().then(setUser); }, []);
  const refresh = useCallback(() => api.list().then((r) => setProjects(r.projects)).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => { if (user) void refresh(); }, [user, refresh]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr('');
    const f = new FormData(e.currentTarget);
    try {
      const r = mode === 'login'
        ? await api.login(String(f.get('email')), String(f.get('password')))
        : await api.register(String(f.get('name')), String(f.get('email')), String(f.get('password')));
      setUser(r.user);
    } catch (x) { setErr((x as Error).message); }
  };

  if (user === undefined) return <div className="home"><p className="mute">Carregando…</p></div>;

  if (!user) return (
    <div className="home">
      <h1>ArchiVerse 3D</h1>
      <p className="mute">Desenhe a planta em 2D e veja a casa em 3D.</p>
      <form onSubmit={submit} className="card">
        {mode === 'register' && <label>Nome<input name="name" required autoComplete="name" /></label>}
        <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
        <label>Senha<input name="password" type="password" minLength={mode === 'register' ? 8 : 1} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="primary">{mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>{mode === 'login' ? 'Criar uma conta' : 'Já tenho conta'}</button>
      </form>
      <button onClick={onLocal}>Abrir editor sem conta (salva só neste navegador)</button>
    </div>
  );

  return (
    <div className="home">
      <h1>Olá, {user.name}</h1>
      <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const r = await api.create(name.trim()); onOpen(r.project.id); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do novo projeto" aria-label="Nome do novo projeto" />
        <button className="primary">Criar projeto</button>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
      {projects.length === 0 && <p className="mute">Nenhum projeto ainda. Crie o primeiro acima.</p>}
      <ul className="list">
        {projects.map((p) => (
          <li key={p.id}>
            <button className="link" onClick={() => onOpen(p.id)}>{p.name}</button>
            <span className="mute">{new Date(p.updatedAt).toLocaleString('pt-BR')}</span>
            <button onClick={async () => { const n = prompt('Novo nome', p.name); if (n?.trim()) { await api.rename(p.id, n.trim()); void refresh(); } }}>Renomear</button>
            <button onClick={async () => { await api.duplicate(p.id); void refresh(); }}>Duplicar</button>
            <button onClick={async () => { if (confirm(`Excluir “${p.name}”?`)) { await api.remove(p.id); void refresh(); } }}>Excluir</button>
          </li>
        ))}
      </ul>
      <button onClick={onLocal}>Editor local (sem salvar na conta)</button>
      <button onClick={async () => { await api.logout(); setUser(null); }}>Sair</button>
    </div>
  );
}
