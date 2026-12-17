FROM node:22-slim AS build
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Rewrites are fixed at build time, so the API address is a build argument.
ARG VI_API_URL=http://api:8088
ENV VI_API_URL=$VI_API_URL
RUN npm run build

FROM node:22-slim
WORKDIR /web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3088
COPY --from=build /web/.next/standalone ./
COPY --from=build /web/.next/static .next/static
COPY --from=build /web/public public
USER node
EXPOSE 3088
CMD ["node", "server.js"]
