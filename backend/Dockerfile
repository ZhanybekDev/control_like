# syntax=docker/dockerfile:1

# --- deps: production node_modules (with toolchain for native modules bcrypt/baileys) ---
FROM node:24-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev

# --- builder: full deps + compile TypeScript to dist ---
FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- runtime: slim image, prod deps + compiled output only ---
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
# ffmpeg перекодирует видео и голосовые чата в форматы, которые играют везде.
# fonts-dejavu-core — шрифт с кириллицей для надписи на видеоотчётах (drawtext);
# явно, а не транзитивно от ffmpeg: пропади зависимость — надпись не встанет.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
