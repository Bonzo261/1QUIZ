# 1QUIZ
# De bouwstap draait altijd op het platform van de bouwmachine (geen emulatie nodig):
# de frontend en de afhankelijkheden zijn puur JavaScript en dus voor elk platform gelijk.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
VOLUME /data
EXPOSE 3000
CMD ["node", "server/index.js"]
