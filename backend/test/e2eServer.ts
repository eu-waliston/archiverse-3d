// Servidor para testes E2E do navegador: API real + repositório em memória (sem banco).
process.env.DATABASE_URL ??= 'postgresql://unused';
process.env.JWT_SECRET ??= 'e2e-secret-e2e-secret-e2e-secret-1234';
process.env.LOG_LEVEL ??= 'silent';
const { createApp } = await import('../src/app');
const { createMemoryRepo } = await import('./memoryRepo');
createApp(createMemoryRepo().repo).listen(3001, () => console.log('e2e api :3001'));
export {};
