# Deployment

The client is static files. The server is one Node.js process that needs WebSockets and keeps matches in memory, so run a single instance per address.

## Everything in one container

The simplest option: one container serves the game and the matches from the same address, with no CORS setup.

```bash
docker build -t cinderfront .
```

```bash
docker run -p 3000:3000 cinderfront
```

Open http://localhost:3000.

## Client on GitHub Pages, server elsewhere

1. Deploy the server (next section) and note its HTTPS address.
2. In the GitHub repository, open Settings, Pages, and choose **GitHub Actions** as the source.
3. Under Settings, Secrets and variables, Actions, Variables, add `DEPLOY_PAGES` with the value `true`, and `SERVER_URL`, for example `https://play.example.com`.
4. Push to `main`. `.github/workflows/pages.yml` tests, builds and publishes the client.
5. On the server, set `CORS_ORIGINS` to the site's origin, for example `https://your-name.github.io`. Use the origin only, without the repository path.

On GitHub's free plan, Pages needs a public repository.

GitHub Pages uses HTTPS, so browsers refuse an unencrypted server. Without `SERVER_URL` the site still works for practice with bots. Adding `?server=https://other.example.com` to the page address connects to a different server.

## Free server on Render

`render.yaml` holds every setting, so there is nothing to fill in. Render's free plan gives 512 MB, a tenth of a CPU and 5 GB of traffic a month ([limits](https://render.com/docs/free)). CI plays matches at that size.

1. Create an account at [render.com](https://render.com).
2. Open the [setup link](https://render.com/deploy?repo=https://github.com/haykshahnazaryan/cinderfront) and apply it. For your own copy, choose **New**, then **Blueprint**, and select your repository. If you host the client elsewhere, change `CORS_ORIGINS` in `render.yaml` first.
3. When the service is live, open `https://<your address>/health` and wait for `"ready":true`.
4. Set that address as the `SERVER_URL` repository variable and run the Pages workflow.

The free service sleeps after 15 minutes without players. The next visitor waits up to two minutes while it wakes, and the game tells them so. Matches in progress keep it awake.

## Free server on Northflank

Northflank's free Sandbox plan keeps a service running without sleeping and builds straight from the `Dockerfile`. It requires a payment card. Terms change, so check [their pricing](https://northflank.com/pricing) first.

1. Create an account and a project, then create a new **combined service**.
2. Select this repository and the `main` branch, and choose **Dockerfile** as the build option.
3. Add these environment variables:

   | Name | Value |
   | --- | --- |
   | `CORS_ORIGINS` | `https://your-name.github.io` |
   | `TRUST_PROXY` | `1` |
   | `MAX_ROOMS` | `4` |

4. Under Networking, add port `3000` with protocol **HTTP** and public access. HTTPS and an address ending in `.code.run` are created for you.
5. Under Resources, pick a free option with at least 512 MB of memory and as much CPU as the plan allows.
6. Add an HTTP health check on port `3000` with the path `/health` and an initial delay of 60 seconds (small plans start slowly), then create the service.
7. Open `https://<your address>/health`. When it shows `"ready":true`, set that address as the `SERVER_URL` repository variable and run the Pages workflow.

Set a billing alert so an unexpected charge cannot go unnoticed.

## Server hosting

Any host with long-lived WebSockets works: Render, Railway, Fly.io, or your own machine. Serverless platforms do not.

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build:server` |
| Start command | `npm start` |
| Health check | `/health` |

Environment variables are listed in [.env.example](../.env.example). `dist/server` is self-contained: copy it anywhere with Node.js and run it.

To run on your own machine:

```bash
npm ci && npm run build:server
```

```bash
PORT=3000 CORS_ORIGINS=https://your-name.github.io node dist/server/main.js
```

## HTTPS and WSS

Hosting platforms add TLS for you. On your own machine, put a proxy in front. Example for nginx:

```nginx
server {
  listen 443 ssl;
  server_name play.example.com;
  ssl_certificate     /etc/letsencrypt/live/play.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/play.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 120s;
  }
}
```

Set `TRUST_PROXY=1` with this setup, so connection limits use the real visitor address. Alternatively set `TLS_CERT` and `TLS_KEY` and Node.js handles TLS itself.

## Capacity

The server needs 512 MB of memory: loading the maps peaks at about 410 MB, and matches use under 200 MB. The heap caps in the `Dockerfile` and `npm start` keep it there; running `node dist/server/main.js` without them peaks above 600 MB. Every CI run plays a match in a container limited to 512 MB and half a CPU.

`GET /health` reports the smoothed tick time as `tickMs`. Keep it well under 33 ms; above about 20 ms, lower `MAX_ROOMS` or use a faster CPU.
