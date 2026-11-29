# scotri-ui container: build the static app with Node, serve it with an unprivileged nginx (port 8080)
# that also forwards the Scotri API's paths, so the browser stays on one origin.
#
#   docker build -t scotri-ui .
#   docker run -p 8080:8080 -e SCOTRI_API_URL=http://<api-host> scotri-ui   (required; scheme and host only)
#
# VITE_* values are fixed at build time; none is needed for this layout (API calls are same-origin).
FROM node:22-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine@sha256:65e3e85dbaed8ba248841d9d58a899b6197106c23cb0ff1a132b7bfe0547e4c0
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/security-headers.conf /etc/nginx/scotri-security-headers.conf
COPY deploy/15-scotri-env.envsh /docker-entrypoint.d/15-scotri-env.envsh
COPY deploy/40-scotri-config.sh /docker-entrypoint.d/40-scotri-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
USER root
# The web root stays root-owned and read-only for nginx. The start-up script (which needs jq) writes
# config.json to /tmp/scotri, the one directory the nginx user can write; nginx serves it at /config.json.
RUN apk add --no-cache jq \
 && chmod 755 /docker-entrypoint.d/15-scotri-env.envsh /docker-entrypoint.d/40-scotri-config.sh \
 && mkdir -p /tmp/scotri && chown 101:101 /tmp/scotri
USER 101
# Read at start-up into /config.json (deploy/40-scotri-config.sh), all optional:
#   SCOTRI_UI_AUTH_MODE  local (Scotri's own username and password, the default when unset) or dev
#                        (shared token, only by setting it explicitly)
#   SCOTRI_UI_APP_NAME   overrides the product name (unset: the engine's display name, else "Scotri")
#   SCOTRI_UI_LOGO_URL   overrides the logo, e.g. /brand/logo (unset: the engine's logo, else the Scotri mark)
# SCOTRI_API_URL is required, scheme and host only (no default): 15-scotri-env.envsh checks it and the
# container stops at start with the reason when it is missing or carries a path.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    SCOTRI_UI_AUTH_MODE= \
    SCOTRI_UI_APP_NAME= \
    SCOTRI_UI_LOGO_URL=
EXPOSE 8080
