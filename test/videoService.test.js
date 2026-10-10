import test from 'node:test';
import assert from 'node:assert/strict';
import { getYtDlpErrorMessage } from '../services/videoService.js';

test('explains YouTube anti-bot restrictions without recommending cookies', () => {
  const message = getYtDlpErrorMessage(
    { stderr: "Sign in to confirm you're not a bot" },
    'fetching video information'
  );

  assert.match(message, /hosted IPs can still be blocked/i);
  assert.match(message, /do not upload personal browser cookies/i);
});

test('reports unavailable and private media in plain language', () => {
  assert.match(
    getYtDlpErrorMessage({ stderr: 'This video is private' }, 'downloading the video'),
    /private or requires authorization/i
  );
  assert.match(
    getYtDlpErrorMessage({ stderr: 'Video unavailable' }, 'fetching video information'),
    /unavailable, removed, or restricted/i
  );
});

test('reports platform rate limits, unsupported URLs, and missing tools', () => {
  assert.match(
    getYtDlpErrorMessage({ stderr: 'HTTP Error 429: Too Many Requests' }, 'fetching video information'),
    /rate-limiting this server/i
  );
  assert.match(
    getYtDlpErrorMessage({ stderr: 'Unsupported URL: https://example.com/video' }, 'fetching video information'),
    /URL is not supported/i
  );
  assert.match(
    getYtDlpErrorMessage({ code: 'ENOENT' }, 'fetching video information'),
    /yt-dlp is not installed/i
  );
});

test('reports FFmpeg errors and removes URL query strings from diagnostics', () => {
  assert.match(
    getYtDlpErrorMessage({ stderr: 'ffprobe is unavailable' }, 'downloading the video'),
    /FFmpeg or FFprobe is unavailable/i
  );

  const message = getYtDlpErrorMessage(
    { stderr: 'Failed for https://example.com/video?token=private-value' },
    'fetching video information'
  );
  assert.match(message, /https:\/\/example\.com\/video/);
  assert.doesNotMatch(message, /private-value/);
});

test('reports terminated child processes as timeouts', () => {
  assert.match(
    getYtDlpErrorMessage({ killed: true }, 'fetching video information'),
    /Timed out while fetching video information/i
  );
});
