FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/

RUN npm ci --ignore-scripts

COPY shared/ shared/
COPY server/ server/

RUN npm run build --workspace=shared && npm run build --workspace=server

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=2567

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/package.json ./shared/
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/shared/balance ./shared/balance
COPY --from=builder /app/shared/configs ./shared/configs
COPY --from=builder /app/server/package.json ./server/
COPY --from=builder /app/server/dist ./server/dist

EXPOSE 2567
CMD ["node", "server/dist/index.js"]
