# Build from the sdk/ folder (the app links to ../../packages):
#   docker build -f examples/tryon-prototype/Dockerfile -t tryon-prototype .
# Coolify: Base Directory "/sdk", Dockerfile Location "/examples/tryon-prototype/Dockerfile".
FROM node:22-alpine
RUN apk add --no-cache openssl && npm install -g pnpm@12.30.1

WORKDIR /sdk

# 1. The SDK packages the app uses, built to dist/.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json tsconfig.json ./
COPY packages ./packages
COPY examples/express-example/package.json ./examples/express-example/package.json
RUN pnpm install --frozen-lockfile --filter "./packages/*" \
 && pnpm --filter "./packages/*" build

# 2. The app.
COPY examples/tryon-prototype ./examples/tryon-prototype
WORKDIR /sdk/examples/tryon-prototype
RUN pnpm install --frozen-lockfile

# The database lives in /data so a Coolify volume can keep it between deploys.
RUN mkdir -p /data && sed -i 's#file:dev.sqlite#file:/data/dev.sqlite#' prisma/schema.prisma \
 && pnpm prisma generate && pnpm build

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
VOLUME ["/data"]
CMD ["sh", "-c", "pnpm prisma migrate deploy && pnpm start"]
