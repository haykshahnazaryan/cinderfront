/** Bundles the server with every dependency into one file, so deployment needs only Node and dist/server. */
import { build } from 'esbuild';
await build({
  entryPoints: ['server/src/main.ts'], outfile: 'dist/server/main.js', bundle: true, platform: 'node', format: 'esm', target: 'node20',
  // Optional native accelerators for ws; it falls back to JavaScript without them.
  external: ['bufferutil', 'utf-8-validate'], tsconfig: 'tsconfig.json', sourcemap: true, legalComments: 'linked',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
await (await import('node:fs/promises')).writeFile('dist/server/package.json', '{ "type": "module" }\n');
console.log('server -> dist/server/main.js');
