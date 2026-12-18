import { VideoService } from '../services/videoService.js';

export async function getVideoInfo(req, res) {
  try {
    const { url } = req.body || {};

    if (!isHttpUrl(url)) {
      return res.status(400).json({
        success: false,
        error: 'A valid HTTP or HTTPS video URL is required'
      });
    }

    const videoInfo = await VideoService.getVideoInfo(url);
    res.json(videoInfo);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Internal server error: ' + error.message
    });
  }
}

export async function downloadVideo(req, res) {
  try {
    const { url, format, mode = 'video' } = req.body || {};

    if (!isHttpUrl(url)) {
      return res.status(400).json({
        success: false,
        error: 'A valid HTTP or HTTPS video URL is required'
      });
    }

    if (!['video', 'audio'].includes(mode)) {
      return res.status(400).json({
        success: false,
        error: 'Output mode must be video or audio'
      });
    }

    if (mode === 'video' && (typeof format !== 'string' || !format.trim() || format.length > 200)) {
      return res.status(400).json({
        success: false,
        error: 'A valid video format is required'
      });
    }

    // Send initial status
    res.setHeader('Content-Type', 'application/json');
    
    console.log(`📊 Output selected: ${mode}${mode === 'video' ? ` (${format})` : ''}`);

    const result = await VideoService.downloadVideo(url, format, mode);

    if (!result.success) {
      return res.json({
        success: false,
        error: result.error
      });
    }

    // Send success response with file info
    res.json({
      success: true,
      message: `${mode === 'audio' ? 'Audio' : 'Video'} ready for download`,
      filename: result.filename,
      downloadId: result.downloadId,
      fileSize: result.fileSize,
      fileSizeMB: result.fileSizeMB
    });

  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({
      success: false,
      error: 'Download failed: ' + error.message
    });
  }
}

export async function getFile(req, res) {
  let acquiredDownloadId;

  try {
    const downloadId = req.params?.downloadId || req.body?.downloadId;

    if (!downloadId) {
      return res.status(400).json({
        success: false,
        error: 'Download ID is required'
      });
    }

    const fileInfo = VideoService.getDownloadFile(downloadId);

    if (!fileInfo.success) {
      return res.status(404).json({
        success: false,
        error: fileInfo.error
      });
    }

    acquiredDownloadId = fileInfo.downloadId;

    // Set a standards-compliant attachment header, including for Unicode filenames.
    res.attachment(fileInfo.filename);
    res.setHeader('Content-Length', fileInfo.fileSize);
    res.setHeader('Cache-Control', 'private, no-store');

    let released = false;
    const releaseDownload = () => {
      if (released) return;
      released = true;
      VideoService.releaseDownload(fileInfo.downloadId);
    };

    res.once('finish', releaseDownload);
    res.once('close', releaseDownload);
    fileInfo.stream.once('error', (error) => {
      console.error('File stream failed:', error.code || error.message);
      releaseDownload();
      if (res.headersSent) {
        res.destroy();
      } else {
        res.status(500).json({
          success: false,
          error: 'Error streaming file'
        });
      }
    });

    fileInfo.stream.pipe(res);
  } catch (error) {
    if (acquiredDownloadId) {
      VideoService.releaseDownload(acquiredDownloadId);
    }
    console.error('File request failed:', error.message);
    res.status(500).json({
      success: false,
      error: 'Unable to stream the download file'
    });
  }
}

function isHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;

  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol)
      && Boolean(url.hostname)
      && !url.username
      && !url.password;
  } catch (error) {
    return false;
  }
}
