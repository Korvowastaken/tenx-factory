# Final 2: the harness as a linux/amd64 OCI image. Serves the front door on $PORT.
# Models only through SIMHOURS_MODEL_* ; product repos pushed to SIMHOURS_GIT_REMOTE ; files in SIMHOURS_WORKDIR.
# No personal credentials are in this image.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates util-linux \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @openai/codex@0.177.3 \
 && useradd --create-home --shell /bin/bash builder \
 && useradd --system --no-create-home --shell /usr/sbin/nologin tenx-examiner \
 && mkdir -p /srv/tenx-holdouts /srv/tenx-gate \
 && chown tenx-examiner:tenx-examiner /srv/tenx-holdouts && chmod 700 /srv/tenx-holdouts && chmod 755 /srv/tenx-gate \
 && git config --system safe.directory '*'
WORKDIR /opt/tenx-factory
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && chmod -R a+rX /opt/tenx-factory
COPY routing.yaml ./
COPY src ./src
COPY kit ./kit
ENV PORT=8080 NODE_NO_WARNINGS=1 TENX_QUIET=0 SIMHOURS_WORKDIR=/work
EXPOSE 8080
CMD ["node", "src/main.mjs"]
