# Tahap 1: gabungkan & kecilkan berkas web (build.mjs). Tahap 2: sajikan dengan nginx.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
ARG NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
RUN NODE_ENV=$NODE_ENV npm run build

FROM nginx:stable-alpine
RUN apk add --no-cache jq
COPY --from=build /app/dist /usr/share/nginx/html
COPY docker/nginx.conf.template /etc/catu/nginx.conf.template
COPY docker/40-catu-web.sh /docker-entrypoint.d/40-catu-web.sh
# index.html asli disimpan di luar folder web; versi berisi konfigurasi dibuat saat container mulai.
RUN mv /usr/share/nginx/html/index.html /etc/catu/index.html && chmod +x /docker-entrypoint.d/40-catu-web.sh
EXPOSE 80
