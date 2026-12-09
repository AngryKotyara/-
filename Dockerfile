FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
COPY frontend/public frontend/public
COPY scripts scripts
COPY backend backend
RUN node scripts/build.mjs && mkdir -p backend/var && chown -R node:node backend/var
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node", "backend/src/server.mjs"]
