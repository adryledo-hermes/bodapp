#!/usr/bin/env bash
# ------------------------------------------------------------------
# Bodapp deploy-to-Hetzner script — invoked by the GitHub Actions
# workflow (deploy.yml) over SSH, or run manually on the VPS.
#
# Scope: BUSINESS LOGIC ONLY — the Bodapp compose stack (postgres +
# migrate + app). Infrastructure (Caddy / TLS / firewall) lives in the
# SEPARATE pipeline .github/workflows/infra.yml + deploy/caddy/
# setup-caddy.sh and is never invoked, checked or probed from here.
#
# Strategy (zero build-downtime, graceful swap, health-gated rollback):
#   0. disk pre-flight: prune reclaimable docker disk (builder cache +
#      dangling images), fail fast with df output if still too low
#   1. fetch code (storage/ photos preserved)
#   2. obtain the new image: PULL the CI-built one when IMAGE_REF is set
#      (default path — GitHub Actions builds it, so this box never compiles),
#      otherwise build locally; the old container keeps serving either way
#   3. run prisma migrations against the new image
#   4. recreate ONLY the app container — postgres stays up untouched
#   5. gate on health: GET http://127.0.0.1:3001/healthz, then assert
#      the port is still bound loopback-only
#   6. on failure: re-tag the previous image and roll the app back
#
# Network contract: compose publishes the app loopback-only
# (127.0.0.1:3001:3001) — reachable only from this host, never from
# a network.
#
# Env vars read:
#   REPO_DIR - absolute path to the checked-out repo (default /opt/bodapp)
#   BRANCH   - git branch to deploy (default main)
#   IMAGE_REF - prebuilt image to pull, e.g. ghcr.io/owner/bodapp:<sha>.
#               Empty (manual run) → build locally with docker compose.
#               A failed pull falls back to the local build with a loud
#               warning, so a private/unpublished package never blocks a
#               deploy.
#   GHCR_USER / GHCR_TOKEN - optional registry credentials, used only when
#               an anonymous pull fails (public packages need neither).
#   APP_PORT - obsolete, ignored. The port is fixed at 3001.
#   DEPLOY_MIN_FREE_KB   - fail before building when / has less free space
#                          (default 6291456 KiB = 6GiB for a local build,
#                          2097152 KiB = 2GiB when only pulling)
# ------------------------------------------------------------------
set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/bodapp}"
BRANCH="${BRANCH:-main}"
IMAGE_REF="${IMAGE_REF:-}"
GHCR_USER="${GHCR_USER:-}"
GHCR_TOKEN="${GHCR_TOKEN:-}"
APP_HOST="127.0.0.1"
APP_PORT="3001"   # compose publishes 127.0.0.1:3001:3001 (loopback-only)

cd "$REPO_DIR"
echo "==> [deploy] working in $REPO_DIR (branch $BRANCH)"

# --- 1. Fetch latest code --------------------------------------------------
git fetch --all --tags
git reset --hard origin/"$BRANCH"
# CRITICAL: git clean -fd removes untracked files, which would delete the
# storage/ directory (not git-tracked) and ALL uploaded photos. Exclude it.
# (.env is gitignored, so it survives — ignored files are never removed
# without -x, and the pipeline rewrites it before this script runs anyway.)
git clean -fd -e storage/

# --- 2. Photo-storage mount must be writable by the container (uid 1001) ---
mkdir -p storage/photos
chown -R 1001:1001 storage 2>/dev/null \
  || chmod -R 777 storage 2>/dev/null \
  || true

# --- 2b. Disk pre-flight: reclaim build disk BEFORE building ---------------
# Every deploy leaves a full `next build` in the builder cache and failed
# runs leave even more behind; the runner targets then COPY node_modules +
# .next/standalone twice (app + migrate), so a full volume kills the build
# minutes later with "no space left on device" (Dockerfile:73). Prune ONLY
# reclaimable disk:
#   - builder cache: ALL unused records (-a). Records shared with the
#     existing images are docker's "active" set and survive this prune,
#     so the next build still starts warm. (The old --keep-storage SIZE
#     CAP pruned NOTHING whenever the cache sat below the cap — the
#     exact no-op seen in the failed run: cache 5.37GB < 6GiB cap,
#     0B reclaimed, gate tripped. Docker 29 also renamed that flag to
#     --reserved-space with changed semantics, so we no longer pass any
#     space flag: -a reclaim semantics are stable across versions.)
#   - DANGLING (untagged) images only. The running image is tagged and the
#     rollback snapshot (next step) reads it off the running container, so
#     this can never take away the rollback target.
# df output stays in the log before/after, so a failure is diagnosable from
# the workflow run alone.
echo "==> [deploy] disk before prune:"; df -h / | tail -1
docker system df || true

# Reclaim for real. The previous block (builder prune -af + image prune -f)
# reclaimed 0B on a 91%-full volume, which is what killed the deploy at
# `docker compose run migrate` (container created, then the box stopped
# answering sshd for 60s → "Timeout, server not responding", exit 255).
# Three reasons it was a no-op, fixed one by one below:
#   1. `image prune -f` only drops DANGLING layers. The 2.4GB of old
#      `ghcr.io/...:<sha>` tags are unused but not dangling → need -a.
#   2. Docker 29 keeps a default "reserved space" for the build cache, so
#      `builder prune -a` leaves 3.7GB in place whenever the cache sits below
#      that reservation → pass --reserved-space 0 (fall back on older CLIs).
#   3. Nothing ever pruned VOLUMES: 16 volumes, 4.4GB, 98% unused. Only
#      dangling volumes OF THIS PROJECT are touched; the postgres volume is
#      in use and any other project's volumes are never eligible.
# Order matters: stopped containers first (their images become reclaimable),
# images last-but-one, volumes only after the project filter.
docker container prune -f || true
docker builder prune -af --reserved-space 0 2>/dev/null \
  || docker builder prune -af \
  || true
# -a: every image not referenced by a container. The running app container
# (and therefore the rollback snapshot taken in the next step) keeps its own.
docker image prune -af || true
# Dangling volumes of THIS compose project only (name: bodapp). No fallback to
# an unfiltered prune: other projects live on this host.
docker volume prune -f --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME:-bodapp}" || true

echo "==> [deploy] disk after prune:"; df -h / | tail -1
docker system df || true

MIN_FREE_KB="${DEPLOY_MIN_FREE_KB:-6291456}"   # 6 GiB
if [ -n "$IMAGE_REF" ]; then
  # Pulling needs far less headroom than a full `next build`.
  MIN_FREE_KB="${DEPLOY_MIN_FREE_KB:-2097152}"  # 2 GiB
fi
AVAIL_KB="$(df -kP / | awk 'NR==2 {print $4}')"
if [ "${AVAIL_KB:-0}" -lt "$MIN_FREE_KB" ]; then
  echo "==> [deploy] FAIL — only ${AVAIL_KB} KiB free on / after pruning (need ${MIN_FREE_KB})." >&2
  echo "    Refusing to start a build that would die halfway ('no space left on device')." >&2
  echo "    If 'docker system df' above shows little reclaimable, the space is held" >&2
  echo "    elsewhere (logs, volumes, other images) — clean it on the host, or lower" >&2
  echo "    DEPLOY_MIN_FREE_KB if the volume is genuinely smaller." >&2
  echo "    Dangling volumes (manual review — never auto-deleted by this script):" >&2
  docker volume ls -qf dangling=true 2>/dev/null | sed 's/^/      /' >&2 || true
  exit 1
fi

# --- 3. Snapshot the running image for rollback ----------------------------
# (Must run BEFORE the pull/retag or `docker compose build`, both of which
# re-point bodapp-app:latest.)
PREV_IMAGE_ID="$(docker inspect -f '{{.Image}}' bodapp-app 2>/dev/null || true)"

# --- 4. Obtain the new image — the old container keeps serving -------------
# Preferred path: CI already built it (IMAGE_REF). Pull + retag, so this box
# never runs `next build` — that build is what exhausted its 1.9 GB of RAM,
# froze sshd and killed the deploy at exit 255.
# `migrate` has a build: section but no image: line, so compose would rebuild
# it on `docker compose run` unless it is tagged too — both names get the
# pulled image.
if [ -n "$IMAGE_REF" ]; then
  echo "==> [deploy] pulling prebuilt image ${IMAGE_REF} ..."
  pulled=0
  if docker pull "$IMAGE_REF"; then
    pulled=1
  elif [ -n "$GHCR_TOKEN" ]; then
    echo "==> [deploy] anonymous pull failed — retrying with registry credentials"
    printf '%s' "$GHCR_TOKEN" | docker login "${IMAGE_REF%%/*}" \
      -u "${GHCR_USER:-github}" --password-stdin || true
    if docker pull "$IMAGE_REF"; then pulled=1; fi
  fi
  if [ "$pulled" = 1 ]; then
    docker tag "$IMAGE_REF" bodapp-app:latest
    docker tag "$IMAGE_REF" bodapp-migrate:latest
    echo "==> [deploy] image ready: ${IMAGE_REF}"
  else
    echo "==> [deploy] WARN — could not pull ${IMAGE_REF}." >&2
    echo "    Likely the GHCR package is still private or unpublished (it is" >&2
    echo "    created by the first green Build job). Falling back to a local" >&2
    echo "    build — slow and memory-hungry on this box, the very thing the" >&2
    echo "    CI build exists to avoid." >&2
    echo "    Fix: repo -> Packages -> bodapp -> Package settings -> visibility Public." >&2
    docker compose build
  fi
else
  echo "==> [deploy] no IMAGE_REF — building locally (previous container keeps serving)..."
  docker compose build
fi

# --- 5. Postgres: start if down, otherwise leave it running untouched ------
docker compose up -d postgres

# --- 6. Migrations against the NEW image, before any traffic switches ------
# (`prisma migrate deploy` — idempotent; a failure aborts here, leaving the
#  old app container serving.)
#
# A node process is the heaviest thing this deploy starts, and this box has
# 1.9GB with no swap: on 2026-12-13 a migrate container that had only been
# *created* took the host down hard enough that sshd stopped answering for 60s
# ("Timeout, server … not responding", exit 255), twice. Most deploys ship no
# schema change at all, so ask postgres first — a psql query costs a few MB —
# and only pay for node when there is something real to apply.
pending_migrations() {
  local applied dir name
  if ! applied="$(docker compose exec -T postgres sh -c \
      'psql -qtA -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
         -c "select migration_name from _prisma_migrations where finished_at is not null"' \
      2>/dev/null)"; then
    # No _prisma_migrations table yet (fresh DB) or psql unavailable: we cannot
    # prove there is nothing to do, so let prisma decide.
    echo "unknown"
    return 0
  fi
  for dir in prisma/migrations/*/; do
    [ -d "$dir" ] || continue
    name="$(basename "$dir")"
    printf '%s\n' "$applied" | grep -Fxq "$name" || echo "$name"
  done
}

PENDING="$(pending_migrations)"
if [ -n "$PENDING" ]; then
  echo "==> [deploy] migrations to apply:"
  printf '%s\n' "$PENDING" | sed 's/^/      /'
  docker compose run --rm migrate
else
  echo "==> [deploy] no pending migrations — migrate container skipped"
fi

# --- 7. Graceful swap: recreate ONLY the app container ---------------------
# --no-deps: postgres/migrate are not touched (migrate already ran above).
# --no-build: the build already happened in step 4; compose never rebuilds
# implicitly here. Docker sends SIGTERM and compose stop_grace_period: 30s
# lets in-flight requests drain before the old container dies.
echo "==> [deploy] swapping app container..."
docker compose up -d --no-build --no-deps --force-recreate app

# --- 8. Health gate ---------------------------------------------------------
http_get() {
  # $1 = url. Prefer curl; fall back to wget. Always a GET (no --spider).
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 5 -o /dev/null "$1" 2>/dev/null
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O /dev/null -T 5 "$1" 2>/dev/null
  else
    return 1
  fi
}

HEALTH_URL="http://${APP_HOST}:${APP_PORT}/healthz"
echo "==> [deploy] waiting for ${HEALTH_URL} ..."
healthy=false
for _ in $(seq 1 45); do          # up to ~90s (cold start + start_period)
  if http_get "$HEALTH_URL"; then healthy=true; break; fi
  sleep 2
done

if ! $healthy; then
  echo "==> [deploy] FAIL — new image never became healthy; logs:" >&2
  docker compose logs --tail=100 app >&2 || true

  # Rollback: put the previous image back and swap again.
  if [ -n "$PREV_IMAGE_ID" ]; then
    echo "==> [deploy] rolling back to previous image ${PREV_IMAGE_ID}..." >&2
    docker tag "$PREV_IMAGE_ID" bodapp-app:latest
    docker compose up -d --no-build --no-deps --force-recreate app
    sleep 5
    if http_get "$HEALTH_URL"; then
      echo "==> [deploy] rollback OK — previous version serving again" >&2
    else
      echo "==> [deploy] rollback did NOT clear either — manual intervention" >&2
    fi
  else
    echo "==> [deploy] no previous image to roll back to (first deploy?)" >&2
  fi
  docker compose ps >&2 || true
  exit 1
fi
echo "==> [deploy] OK — app healthy on ${HEALTH_URL}"

# Security assertion: the app must never be published beyond loopback.
# A mismatch means docker-compose.yml regressed (0.0.0.0) — fail loudly.
published="$(docker compose port app 3001 2>/dev/null | head -1 || true)"
case "$published" in
  127.0.0.1:3001)
    echo "==> [deploy] OK — app bound loopback-only (127.0.0.1:3001)"
    ;;
  *)
    echo "==> [deploy] FAIL — app port published as '${published:-<nothing>}', expected 127.0.0.1:3001." >&2
    echo "    The app must only be reachable by Caddy on this host. Fix docker-compose.yml." >&2
    docker compose ps >&2 || true
    exit 1
    ;;
esac

docker compose ps
echo "==> [deploy] done."
