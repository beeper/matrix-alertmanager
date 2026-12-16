FROM node:24.24.0-alpine

ENV APP_PORT="3000"

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY . .

EXPOSE 3000

CMD ["node", "src/app.js"]
