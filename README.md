# Cinderfront

An original WWII multiplayer first-person shooter that runs in the browser. Up to 32 players, three explorable maps, four modes, server-controlled bots, and offline practice.

**[Play in your browser](https://haykshahnazaryan.github.io/cinderfront/)** online or against bots. The free server sleeps when nobody is playing, so the first online match can take up to two minutes to start.

![Stalingrad](assets/previews/stalingrad.jpg)

Cinderfront has the pace of early-2000s shooters, but it is its own game: the name, maps, models, textures, sounds and music were all made for this project. See [ASSETS.md](documentation/ASSETS.md).

## Run it locally

You need Node.js 24 (20.19 and 22.12 or newer also work) and a browser with WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:4200. The multiplayer server runs on port 3000. To play against yourself, open a second browser window and join through the Server Browser.

| Command | What it does |
| --- | --- |
| `npm run dev` | Client and server with live reload |
| `npm run build` | Production client in `dist/client`, server in `dist/server` |
| `npm start` | Run the built server |
| `npm test` | Unit and simulation tests, including full bot matches |
| `npm run test:e2e` | Two real Chrome sessions against the real server (needs Google Chrome) |
| `npm run typecheck` | Strict TypeScript and Angular template checks |
| `npm run assets` | Rebuild models and baked lighting after changing `tools/` or `maps/` |
| `npm run previews` | Re-render the map preview images from the built client |

After editing a map, run `npm run bake`. The game still works with a stale bake, but indoor shading is lost and the console says so.

## Controls

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| W A S D | Move | 1 to 4, wheel | Switch weapon |
| Mouse | Look | G | Quick grenade |
| Left / right button | Fire / aim | E | Plant or defuse |
| R | Reload | Tab | Scoreboard |
| Space | Jump | T / Y | Chat to all / team |
| Ctrl or C | Crouch | M | Team and class |
| Shift | Sprint | Esc | Pause |

Browsers reserve Ctrl+W, which closes the tab. Play fullscreen or crouch with C.

## Project layout

| Folder | Contents |
| --- | --- |
| `client/` | Angular interface (`src/app`) and the Three.js engine (`src/game`), kept separate |
| `server/` | Node.js and Socket.IO host: rooms, validation, limits |
| `shared/` | Simulation used by both sides: movement, weapons, combat, bots, modes, protocol |
| `maps/`, `weapons/`, `characters/` | Level layouts and balance data |
| `audio/` | Sound synthesis and the original score |
| `assets/` | Generated models, baked lighting and preview images |
| `tools/`, `tests/` | Asset generators and tests |
| `documentation/` | [Architecture](documentation/ARCHITECTURE.md), [deployment](documentation/DEPLOYMENT.md), [assets and licences](documentation/ASSETS.md) |

Code is under the [MIT licence](LICENSE).
