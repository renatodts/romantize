# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine
WORKDIR /repo
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/core packages/core
RUN npm ci --omit=dev -w @romantize/api && npm cache clean --force
COPY apps/api/src apps/api/src
COPY apps/api/migrations apps/api/migrations
ARG VERSION=dev
ENV VERSION=$VERSION
USER node
EXPOSE 3001
HEALTHCHECK CMD wget -qO /dev/null http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "apps/api/src/main.ts"]
