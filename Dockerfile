# Build stage: the full image has the tools to compile better-sqlite3 when needed.
FROM node:26 AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# Version details for the Settings screen. The GitHub build fills these in from git;
# without them the version from package.json is shown.
ARG STUIVER_GIT_DESCRIBE=""
ARG STUIVER_COMMIT=""
ARG STUIVER_BUILD_DATE=""
RUN npm run build && npm prune --omit=dev

# Runtime stage: only what is needed to run.
FROM node:26-slim
WORKDIR /app
# BODY_SIZE_LIMIT: room for the photo or PDF of a receipt (at most 10 MB) with its form.
# SHUTDOWN_TIMEOUT: seconds to wait for a connection that hangs when Stuiver is stopped. The
# last copy for the backup is written after that, and Docker ends the program after ten.
ENV NODE_ENV=production DATA_DIR=/data PORT=3000 BODY_SIZE_LIMIT=12M SHUTDOWN_TIMEOUT=5
COPY --from=build /app/build build
COPY --from=build /app/node_modules node_modules
COPY package.json LICENSE ./
COPY licenses licenses
COPY scripts scripts
# scripts/restore.js reads which database changes this version knows.
COPY src/lib/server/migrations src/lib/server/migrations
COPY docker-entrypoint.sh /usr/local/bin/
RUN mkdir /data && chown node:node /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
	CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "build"]
