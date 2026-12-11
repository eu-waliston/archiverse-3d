import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // O backend responde em /api; com o proxy o navegador vê tudo como mesma origem (cookies SameSite funcionam).
  server: { proxy: { '/api': { target: process.env.API_TARGET ?? 'http://localhost:3001', changeOrigin: false } } },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'], r3f: ['@react-three/fiber', '@react-three/drei'], react: ['react', 'react-dom'] } } } },
  test: { include: ['src/**/*.test.ts'] },
});
