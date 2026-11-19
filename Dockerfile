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
RUN npm run build

FROM nginx:1.29-alpine
# deploy/nginx.conf é template: o entrypoint da imagem aplica envsubst em
# /etc/nginx/templates/*.template e gera conf.d/default.conf.
# API_UPSTREAM: destino do proxy /api (sem o prefixo). Sobrescreva no run/compose.
ENV API_UPSTREAM=http://api:8000
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
