FROM node:20-alpine AS builder
WORKDIR /app
ARG VITE_API_URL=https://api.afterlead.io
ARG VITE_API_KEY
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_API_KEY=$VITE_API_KEY
COPY package*.json ./
COPY .env* ./
RUN npm ci || npm install
COPY . .
RUN npm run build

FROM nginx:alpine AS production
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /usr/share/nginx/html/../conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
