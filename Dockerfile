FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV PATH="/opt/yt-dlp/bin:${PATH}"
ENV YT_DLP_PATH=/opt/yt-dlp/bin/yt-dlp
ENV FFMPEG_LOCATION=/usr/bin
ENV DOWNLOADS_DIR=/app/downloads

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/yt-dlp \
    && /opt/yt-dlp/bin/pip install --no-cache-dir "yt-dlp==2026.12.12" \
    && /opt/yt-dlp/bin/yt-dlp --version \
    && ffmpeg -version >/dev/null \
    && ffprobe -version >/dev/null

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p "${DOWNLOADS_DIR}"

EXPOSE 10000

CMD ["npm", "start"]
