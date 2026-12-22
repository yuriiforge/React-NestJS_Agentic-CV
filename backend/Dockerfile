# syntax=docker/dockerfile:1

# ---- base: shared runtime -------------------------------------------------
FROM node:26-alpine AS base
WORKDIR /app

# ---- deps: all dependencies (cached until package*.json changes) ----------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---- dev: hot reload, used by `docker compose up --watch` -----------------
# Source files are synced in by Compose watch (see compose.yaml), so the
# image doesn't need rebuilding on every edit.
FROM deps AS dev
ENV NODE_ENV=development
COPY . .
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# ---- build: compile TypeScript, then drop dev dependencies ----------------
FROM deps AS build
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- prod: small image, compiled JS only, non-root user -------------------
FROM base AS prod
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "dist/main.js"]
