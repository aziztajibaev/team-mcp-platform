FROM node:24-bookworm-slim AS build

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_MCP_HTTP_URL=https://mcp.greenwhite.uz/mcp
ARG MCP_INTERNAL_URL=http://127.0.0.1:3000/mcp
ENV NEXT_PUBLIC_MCP_HTTP_URL=${NEXT_PUBLIC_MCP_HTTP_URL}
ENV MCP_INTERNAL_URL=${MCP_INTERNAL_URL}
ENV MCP_PORT=3000
ENV MCP_HTTP_HOST=127.0.0.1
ENV MCP_REPO_ROOT=/app
ENV DATABASE_URL=file:./data/teammcp.db

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts

RUN npm ci
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS production

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV MCP_REPO_ROOT=/app
ENV DATABASE_URL=file:./data/teammcp.db
ENV MCP_HTTP_HOST=127.0.0.1
ENV MCP_PORT=3000
ENV WEB_HOST=127.0.0.1
ENV WEB_PORT=3001
ENV PUBLIC_HOST=0.0.0.0
ENV PUBLIC_PORT=8888
ENV NEXT_PUBLIC_MCP_HTTP_URL=https://mcp.greenwhite.uz/mcp

COPY --from=build /app/package.json /app/package-lock.json /app/tsconfig.base.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps ./apps
COPY --from=build /app/packages ./packages
COPY --from=build /app/scripts ./scripts

RUN mkdir -p /app/data

EXPOSE 8888

CMD ["node", "scripts/production-start.mjs"]

