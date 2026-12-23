# Single image: the server serves the API and the built front end; data lives in /dados.
FROM oven/bun:1.5@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile && bun run --filter '@broto/web' build

FROM oven/bun:1.5-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production WEB_DIR=/app/apps/web/dist PORT=3000 DATA_DIR=/dados
# No root (#461): the `bun` user (uid 1000, already in the base image) owns only /dados. The code in /app
# belongs to root, read-only for it. Creating and chowning before VOLUME makes a new volume start owned by it.
# git, gh, Node and ssh for the agents' commands and the database tunnel (ADR 0062, 0131, 0184)
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends git gh nodejs npm openssh-client ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /dados && chown bun:bun /dados
VOLUME /dados
USER bun
EXPOSE 3000
# No curl in the slim image: bun itself runs scripts/healthcheck.ts (health 200 with "publico" and MCP bridge other than 404).
HEALTHCHECK --interval=30s --timeout=8s --start-period=20s --retries=3 \
  CMD ["bun", "scripts/healthcheck.ts"]
CMD ["bun", "apps/server/src/main.ts"]
