# syntax=docker/dockerfile:1
#
# Development image for compose.yaml (hot reload). The deployable image,
# API plus the built UI, is the Dockerfile at the repo root.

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
