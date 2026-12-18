# 🎬 Video Converter - Download Any Video with Best Quality

A full-featured web application to download videos from any popular platform (YouTube, Vimeo, Instagram, TikTok, Dailymotion, and many more) with the best available quality.

## ✨ Features

- 🌍 **Multi-Platform Support**: Download from 100+ video platforms
- 🎯 **Quality Selection**: Choose from 360p to 4K resolution
- ⚡ **Fast Downloads**: Optimized for quick video processing
- 🔒 **Privacy Focused**: No accounts or database; temporary downloads are cleaned up
- 📱 **Responsive Design**: Works on desktop, tablet, and mobile
- 🎵 **Audio-only Downloads**: Download the best available audio stream in its source format
- 🚀 **Reliable**: Built with modern technologies

## 📋 Supported Platforms

- YouTube
- Vimeo
- Instagram
- TikTok
- Dailymotion
- Twitter/X
- Facebook
- Reddit
- Pinterest
- Snapchat
- And 90+ more platforms...

## 🛠️ Tech Stack

### Backend
- **Node.js** - JavaScript runtime
- **Express.js** - Web framework
- **yt-dlp** - Video downloading engine
- **FFmpeg** - Video processing

### Frontend
- **HTML5** - Markup
- **CSS3** - Styling with gradients and animations
- **Vanilla JavaScript** - No dependencies
- **Responsive Design** - Mobile-first approach

## 📦 Prerequisites

Before you begin, ensure you have the following installed:

1. **Node.js** (v22 or higher) - [Download](https://nodejs.org/)
2. **yt-dlp** - Video downloader
   - **Windows**: `choco install yt-dlp` (using Chocolatey)
   - **Mac**: `brew install yt-dlp`
   - **Linux**: `sudo apt install yt-dlp`
3. **FFmpeg** (required to combine separate video and audio streams; audio-only downloads do not require it)
   - **Windows**: `choco install ffmpeg`
   - **Mac**: `brew install ffmpeg`
   - **Linux**: `sudo apt install ffmpeg`

## 🚀 Quick Start

### 1. Clone or Download the Project
```bash
cd video-converter
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Verify yt-dlp is installed
```bash
yt-dlp --version
```

If not installed, follow the instructions above for your OS.

On Windows, the app can also use a Python installation with yt-dlp installed:
```powershell
python -m yt_dlp --version
```

### 4. Start the Server
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

Run the built-in error-handling tests with:
```bash
npm test
```

### 5. Open in Browser
Open your browser and navigate to:
```
http://localhost:3000
```

## 📖 Usage

1. **Choose output** - Select Video or Audio only.
2. **Paste a link** - Enter a URL from a supported platform and fetch its information.
3. **Choose quality** - For video, select one of the available resolutions. Audio downloads use the best available audio stream.
4. **Download** - Start the download; your browser will save the resulting file.

Audio is saved in the source audio format provided by the platform (for example, M4A or WebM). The app does not transcode audio to MP3.

## ☁️ Deploy to Render

This project uses Docker on Render so the service has a consistent Node.js runtime, yt-dlp installation, and FFmpeg/FFprobe binaries. The Dockerfile pins yt-dlp to version `2026.12.12` and installs FFmpeg from Debian packages.

1. Push the project, including `Dockerfile` and `render.yaml`, to your GitHub repository.
2. Sign in to [Render](https://render.com/) and choose **New + → Blueprint**.
3. Connect your GitHub account and select this repository.
4. Review the `link-to-media` web service and choose **Apply**.
5. Wait for the Docker build and deployment to finish, then open the `.onrender.com` URL shown in the service dashboard.

Render checks `/health` to confirm that the server is ready. The application listens on Render's assigned `PORT`; no environment secrets are required. Keep the service to one instance unless completed-download metadata and files are moved to shared storage.

**Important:** The included free plan uses an ephemeral filesystem. Downloaded files are temporary, are removed when the instance restarts, and the app already cleans up old files after an hour. Free web services may sleep while idle and take time to wake. Video downloads also use significant CPU, disk, and bandwidth; use the service only for content you are authorized to download and check Render's current usage limits before sharing the public URL. Persistent storage and higher resource limits require an appropriate paid plan.

**YouTube availability:** YouTube may block requests from Render or other cloud-hosting IP addresses with an anti-bot or sign-in challenge. This is controlled by YouTube and cannot be reliably fixed by the app. Do not upload personal browser cookies to a public deployment. Running the app from your own computer may work for some links, but restricted videos can still require sign-in.

## 🔧 Configuration

### Environment Variables

Optional local settings (the Docker deployment sets downloader paths itself):

```env
PORT=3000
NODE_ENV=development
DOWNLOADS_DIR=./downloads
# Optional overrides:
# YT_DLP_PATH=C:\path\to\yt-dlp.exe
# FFMPEG_LOCATION=C:\path\to\ffmpeg\bin
```

## 📁 Project Structure

```
video-converter/
├── public/                 # Frontend files
│   ├── index.html         # Main HTML
│   ├── styles.css         # Styling
│   └── script.js          # JavaScript
├── routes/                # API routes
│   └── video.js          # Video endpoints
├── controllers/          # Business logic
│   └── videoController.js
├── services/            # Service layer
│   └── videoService.js
├── middleware/          # Custom middleware
│   └── errorHandler.js
├── server.js           # Main server file
├── package.json        # Dependencies
└── README.md          # This file
```

## 🔌 API Endpoints

### GET Video Information
**Endpoint:** `POST /api/video/info`

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
}
```

**Response:**
```json
{
  "success": true,
  "title": "Video Title",
  "duration": 212,
  "thumbnail": "https://...",
  "uploader": "Channel Name",
  "uploadDate": "20230101",
  "formats": [
    {
      "label": "1080p 30fps (mp4)",
      "value": "22",
      "quality": "1080p"
    },
    ...
  ]
}
```

### Download Video
**Endpoint:** `POST /api/video/download`

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "format": "best",
  "mode": "video"
}
```

Set `"mode": "audio"` to download the best audio-only stream; the `format` field is only used in video mode.

**Response:**
```json
{
  "success": true,
  "message": "Video ready for download",
  "downloadId": "opaque-download-id",
  "filename": "video_title.mp4",
  "fileSize": 123456,
  "fileSizeMB": "0.12"
}
```

The frontend sends that `downloadId` to `POST /api/video/file` to stream the file. The browser never submits a filesystem path. Download IDs are process-local and expire when the file is streamed, after one hour, or when the service restarts.

## 🎯 Quality Selection

The application automatically groups available formats by quality:
- 4K (2160p) - Ultra HD
- 2K (1440p) - High Definition
- 1080p - Full HD
- 720p - HD
- 480p - SD
- 360p - Mobile

## ⚠️ Rate Limiting

The API includes rate limiting to prevent abuse:
- **Limit**: 30 requests per 15 minutes per IP
- **Window**: 15 minutes

## 🐛 Troubleshooting

### yt-dlp not found
```bash
# Install yt-dlp
pip install yt-dlp
# Or using system package manager (see Prerequisites)
```

### Video download fails
1. Check if the URL is valid
2. Verify yt-dlp is up to date: `yt-dlp -U`
3. Check internet connection
4. Some videos may have regional restrictions

### Port already in use
Change the PORT in .env file or run:
```bash
PORT=3001 npm start
```

### Large file downloads timeout
Increase the REQUEST_TIMEOUT in .env file (in milliseconds)

## 📊 Performance Tips

1. **Use Chrome/Firefox** for best performance
2. **Close other downloads** to maximize bandwidth
3. **Select appropriate quality** - 4K requires more bandwidth
4. **Use wired connection** for faster downloads
5. **Check disk space** before large downloads

## 🔒 Security & Privacy

- Downloaded media is stored temporarily on the server for streaming to the user
- No personal data is collected
- Submitted full URLs are not logged; query strings are removed from yt-dlp URL diagnostics
- Each download is temporary
- Uses HTTPS recommended for production

## 📝 Legal Notice

This tool is intended for **personal, non-commercial use only**. Users are responsible for:
- Respecting copyright and intellectual property rights
- Complying with platform terms of service
- Following local laws and regulations
- Not distributing copyrighted content

The creators are not liable for misuse of this tool.

## 🚀 Deployment

The repository's `Dockerfile` and `render.yaml` are the supported production deployment configuration. This backend requires a long-running Node.js process, yt-dlp, FFmpeg/FFprobe, and writable temporary disk; a serverless frontend deployment alone does not provide those requirements.

## 💡 Tips & Tricks

1. **Batch Downloads** - Open multiple tabs for concurrent downloads
2. **Quality Comparison** - Check video quality before downloading
3. **Mobile Optimization** - Use mobile-friendly videos (480p or 720p)
4. **Audio Only** - Some platforms allow audio extraction

## 🤝 Contributing

Contributions are welcome! To contribute:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit changes (`git commit -m 'Add AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) - Video downloader
- [Express.js](https://expressjs.com/) - Web framework
- [FFmpeg](https://ffmpeg.org/) - Video processing

## 📞 Support

For issues and questions:
1. Check the Troubleshooting section
2. Review existing GitHub issues
3. Create a new GitHub issue with details

## 🎓 Learning Resources

- [Node.js Documentation](https://nodejs.org/docs/)
- [Express.js Guide](https://expressjs.com/en/guide/routing.html)
- [yt-dlp Documentation](https://github.com/yt-dlp/yt-dlp)
- [Web Development Best Practices](https://developer.mozilla.org/en-US/)

---

**Made with ❤️ for video enthusiasts**

Last Updated: September 2026
