# Builds the game and serves both the client and the multiplayer server from one small container.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000 CLIENT_DIR=/app/client
WORKDIR /app
COPY --from=build /app/dist/server ./server
COPY --from=build /app/dist/client ./client
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
# Live data stays under 100 MB; the cap makes Node collect garbage instead of growing.
CMD ["node", "--max-old-space-size=192", "--max-semi-space-size=8", "server/main.js"]
