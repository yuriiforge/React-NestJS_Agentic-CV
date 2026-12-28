# syntax=docker/dockerfile:1
#
# The deployable image: the NestJS API, which also serves the built React UI
# (one service, one URL). Build from the repo root:
#   docker build -t hiring-helper .
# Local development uses backend/Dockerfile through compose.yaml instead.

FROM node:26-alpine AS base
WORKDIR /app

# ---- frontend: static files in /frontend/dist ------------------------------
FROM base AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- backend: compiled JS, production dependencies only --------------------
FROM base AS backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

# ---- prod: small image, non-root user ---------------------------------------
FROM base AS prod
ENV NODE_ENV=production \
    STATIC_DIR=/app/public
COPY --from=backend --chown=node:node /app/package.json ./
COPY --from=backend --chown=node:node /app/node_modules ./node_modules
COPY --from=backend --chown=node:node /app/dist ./dist
COPY --from=frontend --chown=node:node /frontend/dist ./public
USER node
EXPOSE 3000
# Platforms such as Render set PORT; 3000 otherwise.
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1
CMD ["node", "dist/main.js"]
