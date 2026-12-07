import * as fs from 'node:fs';
import * as path from 'node:path';

export function loadRootEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
      break;
    }
  }
}

export interface AppConfig {
  nodeEnv: string;
  apiPort: number;
  appUrl: string;
  apiUrl: string;
  corsOrigins: string[];
  trustProxy: boolean;
  databaseUrl: string;
  sessionSecret: string;
  csrfSecret: string;
  sessionCookieName: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  storageDriver: 'local' | 's3';
  localStoragePublicDir: string;
  localStoragePrivateDir: string;
  emailDriver: 'outbox' | 'smtp';
  emailFrom: string;
  ownerAcceptExpiryHours: number;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const sessionSecret =
    process.env.SESSION_SECRET ||
    (nodeEnv === 'production'
      ? (() => {
          throw new Error('SESSION_SECRET must be set in production');
        })()
      : 'dev-only-session-secret-change-in-production-0123456789');

  const csrfSecret =
    process.env.CSRF_SECRET ||
    (nodeEnv === 'production'
      ? (() => {
          throw new Error('CSRF_SECRET must be set in production');
        })()
      : 'dev-only-csrf-secret-change-in-production-0123456789');

  const rootDir = path.resolve(process.cwd(), '../..');
  const defaultPublicDir = path.join(rootDir, 'storage', 'public');
  const defaultPrivateDir = path.join(rootDir, 'storage', 'private');

  return {
    nodeEnv,
    apiPort: Number(process.env.API_PORT || process.env.PORT || 4000),
    appUrl: process.env.APP_URL || 'http://localhost:3000',
    apiUrl: process.env.API_URL || 'http://localhost:4000',
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    trustProxy: process.env.TRUST_PROXY === 'true',
    databaseUrl: process.env.DATABASE_URL || '',
    sessionSecret,
    csrfSecret,
    sessionCookieName: process.env.SESSION_COOKIE_NAME || 'nm_session',
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
    cookieSecure:
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : nodeEnv === 'production',
    storageDriver: process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local',
    localStoragePublicDir: path.resolve(
      process.env.LOCAL_STORAGE_PUBLIC_DIR || defaultPublicDir,
    ),
    localStoragePrivateDir: path.resolve(
      process.env.LOCAL_STORAGE_PRIVATE_DIR || defaultPrivateDir,
    ),
    emailDriver: process.env.EMAIL_DRIVER === 'smtp' ? 'smtp' : 'outbox',
    emailFrom: process.env.EMAIL_FROM || 'no-reply@nestmate.local',
    ownerAcceptExpiryHours: Number(process.env.OWNER_ACCEPT_EXPIRY_HOURS || 48),
  };
}
