import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import express from 'express';
import * as fs from 'node:fs';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { loadConfig, loadRootEnvIfPresent } from './common/env';
import { AppErrorFilter } from './common/errors';

loadRootEnvIfPresent();

export async function createConfiguredApp() {
  const config = loadConfig();
  fs.mkdirSync(config.localStoragePublicDir, { recursive: true });
  fs.mkdirSync(config.localStoragePrivateDir, { recursive: true });

  const server = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
    logger: ['log', 'warn', 'error'],
  });

  if (config.trustProxy) {
    server.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  });

  // Public property images only; private files are NEVER exposed statically
  server.use('/public-assets', express.static(config.localStoragePublicDir));

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AppErrorFilter());

  return { app, config };
}

async function bootstrap() {
  const { app, config } = await createConfiguredApp();
  await app.listen(config.apiPort);
  // eslint-disable-next-line no-console
  console.log(`NestMate 2.0 API listening on http://localhost:${config.apiPort}/api/v1`);
}

if (require.main === module) {
  bootstrap().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to start NestMate 2.0 API', err);
    process.exit(1);
  });
}
