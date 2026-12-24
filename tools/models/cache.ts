import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';

/** Reuses a slow result while none of the source files it depends on have changed. */
export function cached<T>(name: string, sources: string[], build: () => T): T {
  const h = createHash('sha1'); for (const s of sources) h.update(readFileSync(s)); const dir = 'node_modules/.cache/cinderfront', file = `${dir}/${name}-${h.digest('hex').slice(0, 16)}.bin`;
  try { return deserialize(readFileSync(file)) as T; } catch { const v = build(); mkdirSync(dir, { recursive: true }); writeFileSync(file, serialize(v)); return v; }
}
