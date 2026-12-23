import { readFileSync } from 'node:fs';

const num = (name: string, fallback: number, min: number, max: number) => {
  const v = Number(process.env[name] ?? fallback);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};
const tls = process.env['TLS_CERT'] && process.env['TLS_KEY'] ? { cert: readFileSync(process.env['TLS_CERT']), key: readFileSync(process.env['TLS_KEY']) } : null;

export const config = {
  port: num('PORT', 3000, 1, 65535),
  host: process.env['HOST'] ?? '0.0.0.0',
  /** Browser origins allowed to connect. "*" is accepted but not recommended in production. */
  origins: (process.env['CORS_ORIGINS'] ?? 'http://localhost:4200,http://127.0.0.1:4200').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  maxRooms: num('MAX_ROOMS', 20, 1, 500),
  maxPerIp: num('MAX_CONNECTIONS_PER_IP', 12, 1, 1000),
  /** Trust X-Forwarded-For. Enable only behind a reverse proxy you control. */
  trustProxy: process.env['TRUST_PROXY'] === '1',
  /** Optional folder with the built client, for single-container hosting. */
  clientDir: process.env['CLIENT_DIR'] ?? '',
  tls,
};
