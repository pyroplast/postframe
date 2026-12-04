# PostFrame — self-hosted app (Next.js standalone server + system ffmpeg + SQLite).
# docker compose up  (see docker-compose.yml), or:
#   docker build -t postframe . && docker run -p 3000:3000 -v postframe-data:/data postframe

FROM node:22-bookworm-slim AS deps
WORKDIR /app
# better-sqlite3 falls back to a source build when no prebuilt binary matches.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/mcp/package.json packages/mcp/package.json
COPY scripts/copy-wasm.mjs scripts/copy-wasm.mjs
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 POSTFRAME_STANDALONE=1
RUN npm run build && npm run mcp:build \
  && npx esbuild scripts/api-key.ts --bundle --platform=node --format=cjs --external:better-sqlite3 --tsconfig=tsconfig.json --outfile=scripts/api-key.cjs

FROM node:22-bookworm-slim AS run
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data && chown node:node /data
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 HOSTNAME=0.0.0.0 \
    DATA_DIR=/data FFMPEG_PATH=/usr/bin/ffmpeg
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
# API key CLI and the MCP server, usable with `docker compose exec`.
COPY --from=build --chown=node:node /app/packages/mcp/dist ./packages/mcp/dist
COPY --from=build --chown=node:node /app/packages/mcp/package.json ./packages/mcp/package.json
COPY --from=build --chown=node:node /app/scripts/api-key.cjs ./scripts/api-key.cjs
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
