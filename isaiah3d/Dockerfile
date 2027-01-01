FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci \
    && npm run build:gen \
    && npm run test:frontend \
    && npm prune --omit=dev --ignore-scripts
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data TRUST_PROXY=1
EXPOSE 8080
CMD ["node", "server.js"]
