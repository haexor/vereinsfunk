# syntax=docker/dockerfile:1
# Production image for apps/web. Build context is the repo root -- see apps/api/Dockerfile for
# the reasoning. Nitro's .output is fully self-contained, so the runtime stage needs neither
# pnpm nor node_modules.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="${PNPM_HOME}:${PATH}"
RUN corepack enable && corepack prepare pnpm@11.11.0 --activate
WORKDIR /workspace

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY packages ./packages
COPY apps ./apps
# Modell zum Freistellen von Kartenfotos im Browser (specs/012): MODNet, Apache-2.0. Feste Revision und
# geprueftes Ergebnis; liegt wegen seiner Groesse (26 MB) nicht im Repository.
ADD --checksum=sha256:07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9 --chmod=644 \
  https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx apps/web/public/models/modnet.onnx
RUN pnpm install --frozen-lockfile --filter @vereinsfunk/web...
# nuxt.config.ts reads NUXT_PUBLIC_* at build time and bakes the values into runtimeConfig, but
# they are deliberately left unset here: Nitro re-reads NUXT_PUBLIC_* from the environment on
# every start, and the process environment wins over any baked or file-based value. That keeps
# one image usable across environments instead of burying a hostname in a layer.
# CI prueft Typen bereits separat (pnpm typecheck); der zusaetzliche vue-tsc-Lauf im Build
# ist unter QEMU-arm64-Emulation ein Kandidat fuer Worker-Thread-Haenger -- siehe nuxt.config.ts.
ENV SKIP_TYPECHECK=true
RUN pnpm --filter @vereinsfunk/web build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=4200
WORKDIR /app
COPY --from=build --chown=node:node /workspace/apps/web/.output ./.output
USER node
EXPOSE 4200
# Port read from the environment, not hardcoded -- NITRO_PORT is configurable. The unauthenticated
# root redirects to /anmelden, so a 302 counts as healthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.NITRO_PORT||4200)+'/',{redirect:'manual'}).then(r => process.exit(r.status < 400 ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", ".output/server/index.mjs"]
