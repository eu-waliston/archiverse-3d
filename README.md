# ArchiVerse 3D

Plantas residenciais 2D → modelo 3D no navegador. Monorepo npm workspaces:

| Pacote | O quê |
|---|---|
| `packages/geometry` | **Geometry Engine** (TypeScript puro, sem UI): planarização, junções esquadrejadas, detecção de cômodos, área interna, sólidos 3D com aberturas, validação. 26 testes. |
| `frontend` | Vite + React + TS. Editor 2D (canvas), visualizador 3D (React Three Fiber), dashboard, autosave, histórico de versões. |
| `backend` | Express + Prisma + PostgreSQL. Auth JWT, CRUD de projetos, versionamento. Valida planos com o mesmo pacote do frontend. |

## Começar

```bash
npm install
npm test                       # testes do motor geométrico
npm run db:up                  # Postgres via Docker
cp backend/.env.example backend/.env && cp frontend/.env.example frontend/.env
npm -w backend exec prisma migrate dev -- --name init
npm run dev:backend            # http://localhost:3001
npm run dev:frontend           # http://localhost:5173
```
Sem backend, o botão “Abrir editor sem conta” usa apenas `localStorage`.

## Geometry Engine (`@archiverse/geometry`)

Entrada: `FloorPlan { walls[], openings[] }` (metros; paredes = eixo + espessura + altura; aberturas = centro medido ao longo da parede).
`analyzeFloorPlan(plan)` devolve:

1. **Planarização** (`graph.ts`): divide paredes em cruzamentos e junções em T, funde nós a 1 mm, remove duplicatas.
2. **Cômodos** (`faces.ts`): percorre as faces do grafo planar (meias-arestas), descarta a face externa e paredes pendentes.
3. **Área interna** (`analyze.ts`): desloca cada aresta da face para dentro em metade da espessura e interseciona as retas vizinhas.
4. **Junções** (`joins.ts`): cantos esquadrejados (miter) em cada nó, com limite de 3× a espessura (acima vira chanfro).
5. **Sólidos 3D**: contorno de cada parede recortado em peças (vãos, peitoril, verga) para extrusão.
6. **Validação**: aberturas fora da parede, perto de junção, sobrepostas, mais altas que a parede; paredes pendentes; ids repetidos.

### Limitações conhecidas
- Cômodo totalmente dentro de outro (ilha/pátio) não vira “furo”; cada contorno é tratado separadamente.
- Paredes curvas e pavimentos múltiplos ainda não existem (`Floor` entra na próxima fase).
- Ângulos muito agudos (< ~20°) usam chanfro em vez de esquadria.
- Um único ponto de coordenada por nó usa busca linear (O(n²)); suficiente para plantas residenciais.

## Decisões (ver `docs/DECISIONS.md`)
