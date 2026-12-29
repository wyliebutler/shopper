# Stage 1: Build the React application
FROM node:22-alpine AS client-build

WORKDIR /app/client
COPY client/package*.json ./
RUN npm install
COPY client/ ./
RUN npm run build

# Stage 2: Install production server dependencies (with native build tools if needed)
FROM node:22-alpine AS server-deps

RUN apk add --no-cache python3 make g++
WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --omit=dev

# Stage 3: Slim production runtime
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app/server

COPY --from=server-deps /app/server/node_modules ./node_modules
COPY server/ ./
COPY --from=client-build /app/client/dist ../client/dist

RUN mkdir -p /app/server/data /app/server/uploads

EXPOSE 9001

CMD ["node", "index.js"]
