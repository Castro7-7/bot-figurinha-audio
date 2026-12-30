FROM node:22-slim
RUN apt-get update && apt-get install -y ffmpeg python3 python3-pip && pip3 install --break-system-packages -U yt-dlp && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
CMD ["node", "index.js"]
