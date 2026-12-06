FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# soyhouston.com is served from the domain root by nginx, so this build uses the
# default base ("/") and site (https://soyhouston.com). BASE_PATH is intentionally
# left unset.
ENV BASE_PATH=/
ARG VCS_REF=unknown
RUN npm run build && printf '%s\n' "$VCS_REF" > /app/dist/version.txt

FROM nginx:alpine
ARG VCS_REF=unknown
LABEL org.opencontainers.image.revision=$VCS_REF
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
