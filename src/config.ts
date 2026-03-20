import path from 'node:path';

const parsePort = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export interface AppConfig {
  port: number;
  jwtSecret: string;
  dataFilePath: string;
  corsOrigin: string;
}

export const config: AppConfig = {
  port: parsePort(process.env.PORT, 3000),
  jwtSecret: process.env.JWT_SECRET || 'applymaster-ai-dev-secret',
  dataFilePath:
    process.env.DATA_FILE_PATH || path.resolve(process.cwd(), 'data', 'dev-db.json'),
  corsOrigin: process.env.CORS_ORIGIN || '*'
};
