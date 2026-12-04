FROM node:26-alpine AS base
RUN apk add --no-cache tzdata
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS test
RUN npm ci && npm cache clean --force
COPY src ./src
COPY test ./test
CMD ["npm", "test"]

FROM base AS prod
ENV NODE_ENV=production PORT=3000 TZ=Asia/Kolkata
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
