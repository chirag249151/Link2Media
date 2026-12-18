import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createReadStream } from 'fs';
import { randomUUID } from 'crypto';

const execFileAsync = promisify(execFile);

function findYtDlpCommand() {
  if (process.env.YT_DLP_PATH) {
    return { executable: process.env.YT_DLP_PATH, args: [] };
  }

  if (os.platform() === 'win32') {
    const pythonPaths = [];
    const pythonRoot = path.join(os.homedir(), 'AppData', 'Local', 'Python');

    try {
      for (const entry of fs.readdirSync(pythonRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          pythonPaths.push(path.join(pythonRoot, entry.name, 'python.exe'));
        }
      }
    } catch (error) {
      // Python may be installed outside the per-user location.
    }

    pythonPaths.push('python.exe');
    for (const pythonPath of pythonPaths) {
      try {
        execFileSync(pythonPath, ['-m', 'yt_dlp', '--version'], {
          stdio: 'ignore',
          timeout: 5000,
          windowsHide: true
        });
        return { executable: pythonPath, args: ['-m', 'yt_dlp'] };
      } catch (error) {
        // Try the next Python installation.
      }
    }

    try {
      execFileSync('py.exe', ['-3', '-m', 'yt_dlp', '--version'], {
        stdio: 'ignore',
        timeout: 5000,
        windowsHide: true
      });
      return { executable: 'py.exe', args: ['-3', '-m', 'yt_dlp'] };
    } catch (error) {
      // Return the standard executable name so missing installations produce a clear runtime error.
    }

    try {
      const result = execFileSync('where.exe', ['yt-dlp.exe'], {
        encoding: 'utf8',
        windowsHide: true
      }).trim();
      if (result) return { executable: result.split(/\r?\n/)[0], args: [] };
    } catch (error) {
      // Fall back to PATH so Windows does not require a specific install directory.
    }
  }

  return {
    executable: os.platform() === 'win32' ? 'yt-dlp.exe' : 'yt-dlp',
    args: []
  };
}

function findFFmpegPath() {
  if (process.env.FFMPEG_LOCATION) return process.env.FFMPEG_LOCATION;

  if (os.platform() === 'win32') {
    try {
      const result = execFileSync('where.exe', ['ffmpeg.exe'], {
        encoding: 'utf8',
        windowsHide: true
      }).trim();
      if (result) return path.dirname(result.split(/\r?\n/)[0]);
    } catch (error) {
      // Check the standard per-user WinGet location on Windows.
    }

    const packagesPath = path.join(
      os.homedir(),
      'AppData',
      'Local',
      'Microsoft',
      'WinGet',
      'Packages'
    );

    try {
      const packageName = fs.readdirSync(packagesPath)
        .find(name => name.startsWith('Gyan.FFmpeg_'));
      if (packageName) {
        const packagePath = path.join(packagesPath, packageName);
        for (const buildName of fs.readdirSync(packagePath)) {
          const binPath = path.join(packagePath, buildName, 'bin');
          if (fs.existsSync(path.join(binPath, 'ffmpeg.exe'))) return binPath;
        }
      }
    } catch (error) {
      // FFmpeg is optional; yt-dlp will report if a selected format needs it.
    }
  }

  if (process.platform === 'linux') {
    for (const candidate of ['/usr/bin', '/usr/local/bin']) {
      if (fs.existsSync(path.join(candidate, 'ffmpeg')) &&
          fs.existsSync(path.join(candidate, 'ffprobe'))) {
        return candidate;
      }
    }
  }

  return null;
}

const YT_DLP = findYtDlpCommand();
const FFMPEG_PATH = findFFmpegPath();
const YT_DLP_RUNTIME_ARGS = ['--js-runtimes', 'node'];
const DOWNLOADS_DIR = path.resolve(
  process.env.DOWNLOADS_DIR || path.join(process.cwd(), 'downloads')
);
const completedDownloads = new Map();
const activeDownloads = new Set();
const DOWNLOAD_TTL_MS = 60 * 60 * 1000;

let cachedDependencyStatus = null;

export function getDependencyStatus() {
  if (cachedDependencyStatus) return cachedDependencyStatus;

  const dependencies = {
    ytDlp: { available: false, version: null },
    ffmpeg: { available: false, version: null },
    ffprobe: { available: false, version: null }
  };

  try {
    const version = execFileSync(YT_DLP.executable, [
      ...YT_DLP.args,
      '--version'
    ], {
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true
    }).trim();
    dependencies.ytDlp = { available: true, version };
  } catch (error) {
    dependencies.ytDlp = {
      available: false,
      version: null,
      error: error.code || error.message
    };
  }

  for (const dependency of ['ffmpeg', 'ffprobe']) {
    try {
      const executable = FFMPEG_PATH
        ? path.join(FFMPEG_PATH, process.platform === 'win32' ? `${dependency}.exe` : dependency)
        : dependency;
      const versionOutput = execFileSync(executable, ['-version'], {
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true
      });
      dependencies[dependency] = {
        available: true,
        version: versionOutput.split(/\r?\n/, 1)[0]
      };
    } catch (error) {
      dependencies[dependency] = {
        available: false,
        version: null,
        error: error.code || error.message
      };
    }
  }

  cachedDependencyStatus = dependencies;
  return cachedDependencyStatus;
}

// Resolve and cache dependency versions once, so /health stays fast.
getDependencyStatus();

function sanitizeDiagnostic(message) {
  return String(message)
    .replace(/https?:\/\/[^\s"'<>]+/gi, (value) => {
      try {
        const url = new URL(value);
        return `${url.protocol}//${url.host}${url.pathname}`;
      } catch (error) {
        return '[URL redacted]';
      }
    })
    .slice(0, 1500);
}

export function getYtDlpErrorMessage(error, action) {
  const details = error.stderr?.trim() || error.message || '';
  const normalized = details.toLowerCase();

  if (error.killed || error.code === 'ETIMEDOUT' || error.signal === 'SIGTERM') {
    return `Timed out while ${action}. The video site may be slow; please try again.`;
  }

  if (error.code === 'ENOENT') {
    return 'yt-dlp is not installed or could not be started. Check the server installation and YT_DLP_PATH setting.';
  }

  if (/sign in to confirm|confirm you're not a bot|not a bot/i.test(normalized)) {
    return 'YouTube rejected this server request with an anti-bot or sign-in check. Updating yt-dlp may help with extractor changes, but hosted IPs can still be blocked. Do not upload personal browser cookies to this public website.';
  }

  if (/private video|this video is private|private content/i.test(normalized)) {
    return 'This video is private or requires authorization. Use a public video or an official download option available to the owner.';
  }

  if (/video unavailable|video is unavailable|has been removed|not available in your country/i.test(normalized)) {
    return 'This video is unavailable, removed, or restricted in this location.';
  }

  if (/http error 429|too many requests|rate.?limit/i.test(normalized)) {
    return 'The video platform is rate-limiting this server. Wait before retrying or use an official download option.';
  }

  if (/unsupported url/i.test(normalized)) {
    return 'This URL is not supported by yt-dlp. Check that it is a direct link from a supported platform.';
  }

  if (/ffmpeg|ffprobe/i.test(normalized)) {
    return 'FFmpeg or FFprobe is unavailable or failed. Install both tools and ensure they are on PATH.';
  }

  return sanitizeDiagnostic(details) || `Failed while ${action}.`;
}

// Ensure downloads directory exists
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

export class VideoService {
  /**
   * Get video information including title, duration, and available quality options
   */
  static async getVideoInfo(url) {
    try {
      const { stdout } = await execFileAsync(YT_DLP.executable, [
        ...YT_DLP.args,
        ...YT_DLP_RUNTIME_ARGS,
        '--force-ipv4',
        '--socket-timeout',
        '30',
        '--retries',
        '3',
        '--no-playlist',
        '-j',
        '--no-warnings',
        url
      ], {
        maxBuffer: 10 * 1024 * 1024,
        timeout: 90000,
        windowsHide: true,
        encoding: 'utf8'
      });

      const data = JSON.parse(stdout);

      // Extract best quality combinations (video + audio)
      const formats = this.getBestFormats(data.formats || []);
      
      return {
        success: true,
        title: data.title || 'Unknown',
        duration: data.duration || 0,
        thumbnail: data.thumbnail || null,
        formats: formats,
        uploader: data.uploader || 'Unknown',
        uploadDate: data.upload_date || 'Unknown'
      };
    } catch (error) {
      const message = getYtDlpErrorMessage(error, 'fetching video information');
      console.error('Video info failed:', {
        exitCode: error.code ?? null,
        signal: error.signal ?? null,
        stderr: sanitizeDiagnostic(error.stderr?.trim() || '').slice(0, 1500),
        message
      });
      return {
        success: false,
        error: message
      };
    }
  }

  /**
   * Get best format combinations (video + audio merged)
   * Returns quality presets that yt-dlp will automatically merge
   */
  static getBestFormats(formats) {
    const videoHeights = new Set();
    
    // Collect available video heights
    formats.forEach(format => {
      if (format.vcodec && format.vcodec !== 'none' && format.height) {
        videoHeights.add(format.height);
      }
    });

    // Sort heights in descending order
    const sortedHeights = Array.from(videoHeights).sort((a, b) => b - a);

    // Create quality options with yt-dlp format selection
    const qualityOptions = [];
    const qualityLabels = {
      2160: '4K (2160p)',
      1440: '2K (1440p)',
      1080: '1080p (Full HD)',
      720: '720p (HD)',
      480: '480p (SD)',
      360: '360p (Mobile)',
      240: '240p'
    };

    sortedHeights.forEach(height => {
      const label = qualityLabels[height] || `${height}p`;
      
      // Use yt-dlp's format selection: bestvideo[height<=X]+bestaudio
      // This ensures we get video + audio merged at the specified quality
      qualityOptions.push({
        label: label + ' (Best Quality)',
        value: `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]`,
        quality: height,
        note: 'Includes best audio'
      });
    });

    // Add highest available quality option
    if (sortedHeights.length > 0) {
      qualityOptions.unshift({
        label: `Best Available (${qualityLabels[sortedHeights[0]] || sortedHeights[0] + 'p'})`,
        value: 'bestvideo+bestaudio/best',
        quality: sortedHeights[0],
        note: 'Highest available quality'
      });
    }

    return qualityOptions;
  }

  /**
   * Download video with specified quality and stream to client
   */
  static async downloadVideo(url, format = 'bestvideo+bestaudio/best', mode = 'video') {
    const downloadId = randomUUID();
    const tempDir = path.join(DOWNLOADS_DIR, downloadId);
    activeDownloads.add(downloadId);
    
    try {
      if (!['video', 'audio'].includes(mode)) {
        throw new Error('Output mode must be video or audio');
      }

      // Create temp directory for this download
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      // Output template
      const outputTemplate = path.join(tempDir, '%(title)s.%(ext)s');
      
      // Build command with format and output template
      const args = [
        ...YT_DLP_RUNTIME_ARGS,
        '--force-ipv4',
        '--socket-timeout',
        '30',
        '--retries',
        '3',
        '--fragment-retries',
        '3',
        '--skip-unavailable-fragments',
        '--no-playlist',
        ...(mode === 'video' ? ['--merge-output-format', 'mp4'] : []),
        '-f',
        mode === 'audio' ? 'bestaudio' : format,
        '-o',
        outputTemplate,
        '--no-warnings',
        url
      ];

      if (FFMPEG_PATH) {
        args.unshift('--ffmpeg-location', FFMPEG_PATH);
      }

      console.log(`Downloading ${mode}${mode === 'video' ? ` with format: ${format}` : ''}`);

      const { stdout, stderr } = await execFileAsync(YT_DLP.executable, [...YT_DLP.args, ...args], {
        maxBuffer: 50 * 1024 * 1024,
        timeout: 600000, // 10 minutes timeout
        cwd: tempDir,
        windowsHide: true,
        encoding: 'utf8'
      });

      // Find the downloaded file
      const files = fs.readdirSync(tempDir);
      const supportedExtensions = mode === 'audio'
        ? ['.m4a', '.mp3', '.opus', '.aac', '.wav', '.flac', '.ogg', '.webm']
        : ['.mp4', '.mkv', '.webm', '.mov'];
      const completedFiles = files.filter(file => !/\.f\d+\./i.test(file) && !file.endsWith('.part'));
      const videoFile = completedFiles.find(file =>
        supportedExtensions.some(extension => file.toLowerCase().endsWith(extension))
      );

      if (!videoFile) {
        if (mode === 'video' && files.some(file => /\.f\d+\./i.test(file))) {
          throw new Error('FFmpeg is required to combine the selected video and audio streams. Install FFmpeg, add it to PATH, and try again.');
        }
        throw new Error(`${mode === 'audio' ? 'Audio' : 'Video'} file not found after download`);
      }

      const filePath = path.join(tempDir, videoFile);
      const fileSize = fs.statSync(filePath).size;
      const fileSizeMB = (fileSize / (1024 * 1024)).toFixed(2);
      completedDownloads.set(downloadId, { filePath, tempDir, filename: videoFile });

      console.log(`✅ ${mode === 'audio' ? 'Audio' : 'Video'} downloaded successfully: ${videoFile} (${fileSizeMB}MB)`);

      return {
        success: true,
        message: `${mode === 'audio' ? 'Audio' : 'Video'} downloaded successfully`,
        downloadId,
        filename: videoFile,
        fileSize: fileSize,
        fileSizeMB: fileSizeMB
      };
    } catch (error) {
      const message = getYtDlpErrorMessage(error, 'downloading the video');
      console.error('Download failed:', {
        exitCode: error.code ?? null,
        signal: error.signal ?? null,
        stderr: sanitizeDiagnostic(error.stderr?.trim() || '').slice(0, 1500),
        message
      });

      // Cleanup temp directory on error
      try {
        if (fs.existsSync(tempDir)) {
          fs.rmSync(tempDir, { recursive: true, force: true });
        }
      } catch (cleanupError) {
        console.error('Failed to clean up incomplete download:', cleanupError.message);
      }

      return {
        success: false,
        error: message
      };
    } finally {
      activeDownloads.delete(downloadId);
    }
  }

  /**
   * Get a completed file by its opaque download ID
   */
  static getDownloadFile(downloadId) {
    try {
      if (typeof downloadId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(downloadId)) {
        return { success: false, error: 'Invalid download ID' };
      }

      const download = completedDownloads.get(downloadId);
      if (!download) {
        return { success: false, error: 'Download expired or is no longer available. Please download the media again.' };
      }
      if (activeDownloads.has(downloadId)) {
        return { success: false, error: 'This download is already being streamed.' };
      }

      const resolvedPath = path.resolve(download.filePath);
      const relativePath = path.relative(DOWNLOADS_DIR, resolvedPath);

      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        return { success: false, error: 'File is outside the downloads directory' };
      }

      if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
        completedDownloads.delete(downloadId);
        return { success: false, error: 'Download file is no longer available. Please download the media again.' };
      }

      const stats = fs.statSync(resolvedPath);
      if (Date.now() - stats.mtimeMs > DOWNLOAD_TTL_MS) {
        this.releaseDownload(downloadId);
        return { success: false, error: 'Download expired. Please download the media again.' };
      }

      const fileSize = stats.size;
      activeDownloads.add(downloadId);

      return {
        success: true,
        downloadId,
        filename: download.filename,
        fileSize: fileSize,
        stream: createReadStream(resolvedPath)
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  static releaseDownload(downloadId) {
    const download = completedDownloads.get(downloadId);
    activeDownloads.delete(downloadId);
    completedDownloads.delete(downloadId);

    if (download) {
      try {
        fs.rmSync(download.tempDir, { recursive: true, force: true });
      } catch (error) {
        console.error('Failed to remove completed download:', error.message);
      }
    }
  }

  /**
   * Cleanup old downloads (older than 1 hour)
   */
  static cleanupOldDownloads() {
    try {
      const entries = fs.readdirSync(DOWNLOADS_DIR, { withFileTypes: true });
      const now = Date.now();

      for (const entry of entries) {
        if (!entry.isDirectory() || activeDownloads.has(entry.name)) continue;

        const dirPath = path.join(DOWNLOADS_DIR, entry.name);
        const stats = fs.statSync(dirPath);
        if (now - stats.mtimeMs <= DOWNLOAD_TTL_MS) continue;

        fs.rmSync(dirPath, { recursive: true, force: true });
        completedDownloads.delete(entry.name);
        console.log(`Cleaned up expired download: ${entry.name}`);
      }
    } catch (error) {
      console.error('Cleanup error:', error.message);
    }
  }

  /**
   * Validate video URL
   */
  static async validateUrl(url) {
    try {
      const { stdout } = await execFileAsync(YT_DLP.executable, [
        ...YT_DLP.args,
        ...YT_DLP_RUNTIME_ARGS,
        '--no-warnings',
        '-e',
        url
      ], {
        maxBuffer: 1024 * 1024,
        timeout: 15000,
        windowsHide: true,
        encoding: 'utf8'
      });

      return {
        valid: !!stdout,
        error: null
      };
    } catch (error) {
      return {
        valid: false,
        error: 'Invalid URL or video not accessible'
      };
    }
  }
}

// Cleanup old downloads every hour
const cleanupInterval = setInterval(() => {
  VideoService.cleanupOldDownloads();
}, 60 * 60 * 1000);
cleanupInterval.unref();

// Initial cleanup
VideoService.cleanupOldDownloads();
