FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace backend
COPY backend backend
COPY backend/data backend/data
RUN npm -w backend run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /repo/backend/dist ./dist
COPY --from=build /repo/backend/data ./data
COPY --from=build /repo/node_modules ./node_modules
COPY backend/package.json ./package.json
EXPOSE 3009
CMD ["node", "dist/server.js"]
