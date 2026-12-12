# Buildboard standalone: the app plus its small proxy server (server/index.ts).
# The container must be able to reach your Jenkins over the network (LAN/VPN).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:standalone

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    BUILDBOARD_MODE=standalone \
    PORT=8080
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/dist ./server/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server/dist/index.js"]
