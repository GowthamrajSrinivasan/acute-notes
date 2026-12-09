# Stage 1: Install dependencies and build Next.js standalone server
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY patches ./patches
COPY scripts/copy-excalidraw-assets.mjs ./scripts/copy-excalidraw-assets.mjs

# --force bypasses macOS/Darwin-specific optional dependencies (e.g. electron / native bindings)
# when installing inside a Linux container.
RUN npm install --force

COPY . .

ARG NEXT_PUBLIC_MCP_FEATURE=on
ARG NEXT_PUBLIC_AI_FEATURE=off
ENV NEXT_PUBLIC_MCP_FEATURE=${NEXT_PUBLIC_MCP_FEATURE}
ENV NEXT_PUBLIC_AI_FEATURE=${NEXT_PUBLIC_AI_FEATURE}
ENV ACUTE_CLOUD_RUN=1
ENV NEXT_TELEMETRY_DISABLED=1

RUN mkdir -p public && npm run build -- --webpack

# Stage 2: Minimal production runtime for Google Cloud Run
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 8080

CMD ["node", "server.js"]
