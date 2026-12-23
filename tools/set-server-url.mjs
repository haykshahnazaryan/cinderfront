/** Writes the multiplayer server address into the production environment before a build. */
import { writeFileSync } from 'node:fs';
const raw = (process.env.SERVER_URL ?? '').trim().replace(/\/$/, '');
if (raw) { const u = new URL(raw); if (!['https:', 'http:', 'wss:', 'ws:'].includes(u.protocol)) throw new Error('SERVER_URL must be an http(s) or ws(s) address'); if (u.protocol === 'http:' || u.protocol === 'ws:') console.warn('SERVER_URL is not encrypted; browsers block it from HTTPS pages such as GitHub Pages.'); }
writeFileSync('client/src/environments/environment.prod.ts', `/** Production: replaced by the deploy workflow (SERVER_URL). Empty means "same origin". */\nexport const environment = { production: true, serverUrl: ${JSON.stringify(raw)} };\n`);
console.log(raw ? `client will connect to ${raw}` : 'client will connect to its own origin');
