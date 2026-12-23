

# --- STAGE 1: Build ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN NODE_ENV=development npm install
COPY prisma ./prisma/
RUN npx prisma generate
COPY . .
RUN npm run build

# --- STAGE 2: Runner ---
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache openssl

COPY package*.json ./
RUN npm install --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma

RUN npx prisma generate

EXPOSE 8090

CMD npx prisma db push --accept-data-loss && node prisma/seed.js && node dist/main