# MakerDesk runs on Node 22.5+ for the built-in node:sqlite. No npm install, no native modules.
FROM node:22-alpine

WORKDIR /app

# No dependencies: package.json is here for the scripts and the engines field.
COPY package.json ./
COPY server.js ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    DB_PATH=/data/makerdesk.db

# SQLite file and the API key live here. Mount a volume at /data on the host,
# otherwise every restart wipes the shop.
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
