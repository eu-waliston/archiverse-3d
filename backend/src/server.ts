import { PrismaClient } from '@prisma/client';
import { createApp } from './app';
import { config } from './config';
import { createPrismaRepo } from './prismaRepo';

const prisma = new PrismaClient();
const server = createApp(createPrismaRepo(prisma)).listen(config.PORT, () => console.log(JSON.stringify({ msg: 'API no ar', port: config.PORT })));
const stop = () => server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
