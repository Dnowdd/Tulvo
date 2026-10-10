FROM public.ecr.aws/docker/library/node:24.13.0-slim AS builder
WORKDIR /app

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

COPY . .
RUN npm run build

FROM public.ecr.aws/docker/library/node:24.13.0-slim AS runner
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter

ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
RUN ln -s /tmp/cache ./.next/cache

CMD ["sh", "-c", "mkdir -p /tmp/cache && exec node server.js"]
