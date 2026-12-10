# Decisões de arquitetura

1. **Motor como pacote compartilhado** (`packages/geometry`) em vez de `frontend/src/engine`. O plano pede que o backend valide a geometria; um pacote único evita duas implementações divergentes. O frontend o consome diretamente.
2. **Planta como documento JSON validado (Zod)**, não tabelas `Wall`/`Opening`. Versões ficam atômicas (snapshot = documento) e o formato independe do canvas/Three.js. Cômodos e áreas são derivados, nunca persistidos. Se surgirem consultas por entidade (relatórios, biblioteca), normalizar depois.
3. **Validação no backend em dois níveis**: schema inválido bloqueia (422); problemas geométricos (ex.: porta sobre junção) voltam como `issues` sem bloquear o autosave, para não perder trabalho em edição parcial.
4. **Versionamento**: versão automática no máximo a cada 10 min (limite de 200 automáticas), versão manual com nota, restaurar grava antes um snapshot do estado atual.
5. **Tailwind adiado**: CSS simples nesta etapa; sem impacto na arquitetura.
6. **Backend roda com `tsx`** (sem etapa de build) enquanto o pacote geométrico é consumido como TS. Para produção, empacotar com tsup/esbuild.
