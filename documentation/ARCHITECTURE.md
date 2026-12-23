# Architecture

## One simulation, three hosts

`shared/src/sim/match.ts` is the whole game: players, weapons, bots, modes, scoring. It only knows how to `send` messages, so the same class runs in three places:

- **Online**: `server/src/rooms.ts` wraps it with Socket.IO.
- **Practice**: `client/src/game/net/practice.worker.ts` runs it in a Web Worker, which is why bots work offline.
- **Tests**: `tests/unit` plays full matches without a browser.

The client talks to a `Transport`; it cannot tell a remote server from the worker.

## Networking

| Topic | How it works |
| --- | --- |
| Tick | Inputs simulate at 60 Hz. The server ticks and sends snapshots at 30 Hz. |
| Authority | Clients send button states and view angles, never positions, hits or damage. |
| Prediction | The client runs `stepBody` at once, then rewinds to each snapshot and replays unacknowledged inputs. |
| Interpolation | Other players are drawn 100 ms in the past, between two known states. |
| Lag compensation | Each input says which moment the shooter was seeing. The server rewinds targets to it, at most 300 ms. |
| Bandwidth | 13 bytes per remote player per snapshot, own state in full precision. Snapshots are dropped, not queued, on slow links. |
| Reconnection | A lost connection keeps its slot and score for 45 seconds. |

Rapier runs the same WebAssembly on both sides, so replays match exactly.

## Anti-cheat

The server enforces time budgets (sped-up clients run out of moves), fire rate, ammunition, reload time, spread, line of sight and legal loadouts. Packets are checked for shape and range. Connections, lobby requests, inputs and chat are rate limited. This stops speed, damage, ammo and teleport cheats. It does not stop aim assistance or wall hacks, because clients receive all player positions.

## Client engine (`client/src/game`)

| System | Folder or file |
| --- | --- |
| Rendering, quality tiers, materials | `render/` |
| Map, sky, weather | `world/` |
| Soldiers, first-person weapon | `entities/` |
| Particles, decals, tracers | `fx/` |
| Input and Pointer Lock | `input/` |
| Prediction, interpolation, transports | `net/` |
| Mixer, spatial audio, music | `audio/` |
| Match state on the client | `match-session.ts` |

The engine never imports Angular. It reports through the `GameUi` interface (`ui/bridge.ts`), implemented by `GameStore` with signals. Per-frame values such as the compass bypass change detection.

## Rendering budget

- All tiling surfaces live in one texture array, so each map chunk is a single draw call.
- Weapons, soldiers and props share one 1024 px atlas. Props are instanced and culled per instance.
- Soldiers have two detail levels. Effects are one instanced batch.
- Ambient light is baked offline per vertex by `tools/bake-lighting.ts`.

## Adding a map

1. Create `maps/src/<name>.ts` using `MapBuilder` from `kit.ts`, and register it in `maps/src/index.ts` and the `MapId` type.
2. Declare spawns before calling `scatter`, so props stay clear of them.
3. Run `npm run bake`, `npm test`, `npm run build:client` and `npm run previews`. Tests check that spawns are clear and objectives are reachable.
