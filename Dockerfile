# Choorma à Chai — one container for the website, customer app, admin and API.
# Works on Oracle Cloud (ARM or AMD), Northflank, Render, or any Docker host.

FROM node:24-bookworm-slim AS build
WORKDIR /app

# better-sqlite3 / sharp may need to compile on a fresh machine.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/app.db

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server

# The database and menu photos live here. Mount a persistent volume on /data.
RUN mkdir -p /data
EXPOSE 3000

CMD ["node", "server/index.ts"]
