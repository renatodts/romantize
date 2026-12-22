# Build from the repository root: docker build -f apps/web/Dockerfile .
# The site is built on the machine's own processor, because its files are the same for all of them. Only the last
# stage is of the server's, which matters when an ARM machine builds for an x64 server.
FROM --platform=$BUILDPLATFORM node:22-alpine AS manifests
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/core/package.json packages/core/

FROM manifests AS build
RUN npm ci
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @romantize/web

FROM node:22-alpine
WORKDIR /repo
COPY --from=manifests /repo ./
ENV NODE_ENV=production
RUN npm ci --omit=dev -w @romantize/web && npm cache clean --force
COPY --from=build /repo/apps/web/build apps/web/build
COPY apps/web/server apps/web/server
ARG VERSION=dev
ENV VERSION=$VERSION
USER node
EXPOSE 3000
HEALTHCHECK CMD wget -qO /dev/null http://127.0.0.1:3000/ || exit 1
CMD ["node", "apps/web/server/main.ts"]
