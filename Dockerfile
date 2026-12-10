# Painel web (S6-07): build estático do Vite servido por nginx.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Same-origin: o proxy reverso encaminha /api para a API (ver .env.example).
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
# Dados de demonstração só com --build-arg VITE_DEMO_MODE=true (nunca em homolog/produção).
ARG VITE_DEMO_MODE=false
ENV VITE_DEMO_MODE=$VITE_DEMO_MODE
ARG VITE_ALLOW_DEMO_IN_PROD=false
ENV VITE_ALLOW_DEMO_IN_PROD=$VITE_ALLOW_DEMO_IN_PROD
RUN npm run build

FROM nginx:1.29-alpine
# deploy/nginx.conf é template: o entrypoint da imagem aplica envsubst em
# /etc/nginx/templates/*.template e gera conf.d/default.conf.
# API_UPSTREAM: destino do proxy /api (sem o prefixo). Sobrescreva no run/compose.
ENV API_UPSTREAM=http://api:8000
# Origens adicionais de MinIO/S3, separadas por espaço, liberadas em img-src e
# connect-src da CSP (os comprovantes vêm de URLs pré-assinadas do MinIO/S3).
# O padrão atende o MinIO local do credly-server (porta 9000 em 127.0.0.1).
# Em homologação/produção, sobrescreva com a origem pública do S3/MinIO
# (ex.: CSP_EXTRA_ORIGINS=https://s3.homolog.exemplo.com); o valor substitui o padrão.
ENV CSP_EXTRA_ORIGINS="http://localhost:9000 http://127.0.0.1:9000"
# Substitui somente variáveis declaradas no template; $host e demais variáveis
# nativas do nginx chegam intactas ao arquivo gerado.
ENV NGINX_ENVSUBST_FILTER="API_UPSTREAM|CSP_EXTRA_ORIGINS"
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
# Cabeçalhos de segurança (CSP com frame-ancestors, X-Frame-Options, HSTS...): o nginx.conf os
# inclui no server e em todo location; o entrypoint gera conf.d/security-headers.inc daqui.
COPY deploy/security-headers.conf /etc/nginx/templates/security-headers.inc.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
