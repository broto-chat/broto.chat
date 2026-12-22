# Single image: the server serves the API and the built front end; data lives in /dados.
FROM oven/bun:1.4@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile && bun run --filter '@broto/web' build

FROM oven/bun:1.4-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643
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
