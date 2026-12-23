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

## Server hosting

Any host with long-lived WebSockets works: Render, Railway, Fly.io, or your own machine. Serverless platforms do not.

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build:server` |
| Start command | `node dist/server/main.js` |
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

`GET /health` reports the smoothed tick time as `tickMs`. Keep it well under 33 ms; above about 20 ms, lower `MAX_ROOMS` or use a faster CPU.
