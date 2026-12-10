# Backend

API REST (Express + Prisma + PostgreSQL). Rotas: `/auth/*`, `/projects/*` (CRUD, duplicar, versões, restaurar).

```bash
cp .env.example .env
docker compose up -d db           # na raiz
npx prisma migrate dev --name init
npm run dev
```
