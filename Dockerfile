FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
WORKDIR /app
ENV NODE_ENV=production TABLES_FILE=/tmp/tables.json GAMES_DIR=/tmp/games
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY api ./api
COPY ui ./ui
USER bun
CMD ["bun", "api/index.tsx"]
