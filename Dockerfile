# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Bodapp — multi-stage Docker image
#
# Build            : CI (deploy.yml `build` job) → GHCR; the VPS pulls.
#                    docker compose build still works for a local/manual run.
# Generated client : npx prisma generate → src/generated/prisma
# Build script     : npm run build = next build --webpack  (Turbopack OOM-kills
#                    on the 1.9GB target box, so we pin the webpack build)
# Runtime          : Next.js standalone server.js, HTTP on port 3001, no DB at
#                    compile time. `prisma migrate deploy` runs at boot (see the
#                    `migrate` service in docker-compose.yml).
# ---------------------------------------------------------------------------

FROM node:22.22.3-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Pin the npm CLI: the node:22 image still ships npm 10.x, which is out of
# support and warns on every install. npm 12.2.3 requires node ^22.22.2 —
# hence the pinned base tag above (22.22.3). Runtime stages keep the bundled
# npm: nothing installs packages there.
RUN npm install -g npm@12.2.3 && npm --version

# ---------- Stage: deps ------------------------------------------------------
# Install ALL dependencies (prod + dev). prisma is a devDependency, but we keep
# it in the final image because `prisma migrate deploy` needs the CLI at boot.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---------- Stage: build -----------------------------------------------------
# Generate the Prisma client + run the production build.
#
# Next.js collects page data during `next build` (incl. /api/auth/login), which
# constructs the Prisma client at module load. That client reads DATABASE_URL
# and throws if it's missing, so the build needs a value set — even though it is
# NEVER used to connect (the real DB is reached only at runtime from the compose
# .env via the `runner` stage, which is a separate stage below, so this
# placeholder is NOT baked into the final image).
#
# NOTE: the ARG/ENV must come AFTER `FROM base AS builder` — ENV lines placed
# before a FROM belong to no stage and are ignored, which is why the build
# previously failed with "DATABASE_URL is not set".
FROM base AS builder
ARG DATABASE_URL=postgresql://build:build@localhost:5432/build
ENV DATABASE_URL=${DATABASE_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx --no-install prisma generate
RUN npm run build

# ---------- Stage: runner ----------------------------------------------------
FROM node:22.22.3-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Port 3001 — internal only. docker-compose publishes it loopback-only
# (127.0.0.1:3001:3001) so only the host's Caddy reverse proxy can reach the
# app; it is never exposed to the network. HOSTNAME stays 0.0.0.0 because
# Docker's port forwarding delivers traffic to the container interface —
# binding loopback inside the container would make the published port dead.
ENV PORT=3001
ENV HOSTNAME="0.0.0.0"
# Pin photo storage path so it's always /app/storage/photos regardless of cwd
# in Next.js standalone mode. Matches the compose bind-mount ./storage:/app/storage.
ENV PHOTO_STORAGE_DIR=/app/storage/photos

# Non-root user (uid/gid 1001, matching the official Next.js standalone image).
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# Full node_modules (superset of the standalone-traced set): guarantees
# @prisma/adapter-pg, pg, the generated client's deps, AND the prisma CLI are
# all present at runtime (prisma is a devDependency, so it isn't in the traced
# standalone output on its own).
COPY --from=builder /app/node_modules ./node_modules
# Next.js standalone server + static assets + public files.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
# Prisma schema + migrations + generated client for runtime queries & migrate.
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
# Full src/ (not just generated): the prisma seed runs via `tsx prisma/seed.ts`
# against the SOURCE, importing ../src/lib/db and ../src/lib/password — those
# must exist in the image or the seed fails with MODULE_NOT_FOUND.
COPY --from=builder /app/src ./src
COPY --from=builder /app/package.json ./package.json

# Photo storage — writable by the non-root user. Compose bind-mounts ./storage
# here (see docker-compose.yml); the host dir must be chowned to uid 1001.
RUN mkdir -p /app/storage/photos && chown -R nextjs:nodejs /app/storage

USER nextjs

EXPOSE 3001

# Self-contained standalone server — no `next start` or node_modules gymnastics.
CMD ["node", "server.js"]
