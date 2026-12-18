import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import videoRoutes from './routes/video.js';
import { errorHandler } from './middleware/errorHandler.js';
import { getDependencyStatus } from './services/videoService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many requests from this IP, please try again later.'
});

app.use('/api/', limiter);

// Routes
app.use('/api/video', videoRoutes);

app.get('/health', (req, res) => {
  const dependencies = getDependencyStatus();
  const ready = dependencies.ytDlp.available &&
    dependencies.ffmpeg.available &&
    dependencies.ffprobe.available;

  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'degraded',
    dependencies
  });
});

// Serve index.html for root path
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling middleware
app.use(errorHandler);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Video Converter Server running on http://localhost:${PORT}`);
  console.log(`🌐 Open your browser and navigate to http://localhost:${PORT}`);
});
