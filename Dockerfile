FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:server
FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node deployment/package*.json ./deployment/
RUN npm ci --prefix deployment --omit=dev
COPY --from=builder --chown=node:node /app/build ./build
COPY --from=builder --chown=node:node /app/deployment/runtime ./deployment/runtime
COPY --chown=node:node deployment/server.mjs deployment/s3.mjs ./deployment/
USER node
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node","deployment/server.mjs"]
