FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json
COPY prisma prisma

RUN npm install --workspace=@nestmate/shared --workspace=@nestmate/api --include-workspace-root=false || npm install

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npx prisma generate --schema=prisma/schema.prisma
RUN npm run build --workspace=@nestmate/shared
RUN npm run build --workspace=@nestmate/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/prisma ./prisma

RUN mkdir -p /app/storage/public /app/storage/private

EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy --schema=prisma/schema.prisma && node apps/api/dist/main.js"]
