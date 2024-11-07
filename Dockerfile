
FROM node:18

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY dist/ /app

EXPOSE 3000

CMD ["node", "dist/server.js"]