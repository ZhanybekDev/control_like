# syntax=docker/dockerfile:1

# --- builder: install deps and produce static bundle in dist/ ---
FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- runtime: nginx serves the SPA and proxies /api to the backend ---
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
# COPY preserves source file modes: an asset saved as 0600 on the dev machine
# reaches nginx unreadable (workers run as `nginx`, files land as root) and is
# served as 403. Force world-readable so no asset can silently disappear.
RUN chmod -R a+rX /usr/share/nginx/html
EXPOSE 80
