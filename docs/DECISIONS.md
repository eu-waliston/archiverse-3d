# Decisões de arquitetura

1. **Motor como pacote compartilhado** (`packages/geometry`) em vez de `frontend/src/engine`. O plano pede que o backend valide a geometria; um pacote único evita duas implementações divergentes. O frontend o consome diretamente.
2. **Planta como documento JSON validado (Zod)**, não tabelas `Wall`/`Opening`. Versões ficam atômicas (snapshot = documento) e o formato independe do canvas/Three.js. Cômodos e áreas são derivados, nunca persistidos. Se surgirem consultas por entidade (relatórios, biblioteca), normalizar depois.
3. **Validação no backend em dois níveis**: schema inválido bloqueia (422); problemas geométricos (ex.: porta sobre junção) voltam como `issues` sem bloquear o autosave, para não perder trabalho em edição parcial.
4. **Versionamento**: versão automática no máximo a cada 10 min (limite de 200 automáticas), versão manual com nota, restaurar grava antes um snapshot do estado atual.
5. **Tailwind adiado**: CSS simples nesta etapa; sem impacto na arquitetura.
6. **Backend roda com `tsx`** (sem etapa de build) enquanto o pacote geométrico é consumido como TS. Para produção, empacotar com tsup/esbuild.

## Rodada 2

7. **Schema v2 (pavimentos)** + `migratePlan`: toda mudança de formato exige um passo de migração e um teste. O backend migra ao ler e ao salvar.
8. **Repositório como interface** (`repo.ts`): rotas e regras não conhecem o Prisma. Permite testar a API de verdade (repositório em memória) e rodar a **mesma suíte contra Postgres** quando `TEST_DATABASE_URL` existe.
9. **Concorrência otimista por `revision`** (`UPDATE … WHERE revision = :base`, atômico no Postgres) e **contador de versões na linha do projeto** em vez de “max+1 com retry”: o lock da linha serializa a alocação, então não existe corrida a tratar.
10. **Cookies httpOnly + refresh rotativo** em vez de token no `localStorage`. Rotas passaram a `/api/*` para o cookie de refresh ter `Path=/api/auth` também atrás do proxy.
11. **Geometria 3D mesclada por cor** e liberada (`dispose`) a cada reconstrução.
12. **Arraste = estado transitório** (`drag`/`endDrag`): cada gesto vira um único passo de desfazer e não dispara autosave no meio.
13. **Editor só aparece após carregar o projeto** (o E2E revelou que editar antes do `load` perdia a edição).
