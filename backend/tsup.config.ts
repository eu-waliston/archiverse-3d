import { defineConfig } from 'tsup';
// O pacote do motor é TS puro no workspace: embutimos no bundle. Prisma e demais deps ficam externas.
export default defineConfig({ entry: ['src/server.ts'], format: ['esm'], target: 'node20', outDir: 'dist', clean: true, noExternal: ['@archiverse/geometry'], sourcemap: true });
