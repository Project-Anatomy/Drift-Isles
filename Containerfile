# SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
# SPDX-License-Identifier: MIT OR CC0-1.0

FROM docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html main.js world.js style.css ./
RUN npm run build && mkdir -p /notices && \
    for lib in three lucide @fontsource/dm-serif-display @fontsource-variable/dm-sans; do \
        cp "node_modules/$lib/LICENSE" "/notices/${lib##*/}.txt" || exit 1; \
    done

FROM docker.io/library/golang:alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS server
COPY container/server.go /src/server.go
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /server /src/server.go

FROM scratch
LABEL org.opencontainers.image.title="Drift Isles" \
      org.opencontainers.image.source="https://github.com/Project-Anatomy/Drift-Isles" \
      org.opencontainers.image.licenses="MIT OR CC0-1.0"
COPY --from=server /server /server
COPY --from=server /usr/local/go/LICENSE /licenses/third-party/go.txt
COPY --from=web /notices/ /licenses/third-party/
COPY --from=web /app/dist/ /site/
COPY LICENSE /licenses/LICENSE
COPY LICENSES/ /licenses/LICENSES/
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/server"]
