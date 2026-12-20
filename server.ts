import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { attachGameSocketServer } from './server/socketHandler.ts';
import { getWordPackCounts } from './server/wordlistLoader.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json());

  // Basic health & wordpack meta endpoints (useful for Render/Railway/Fly.io health checks)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'shefra',
      rooms: gameServer.getActiveRoomCount(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/wordpacks', (_req, res) => {
    res.json({ packs: getWordPackCounts() });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  const gameServer = attachGameSocketServer(io);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path.startsWith('/api')) {
        return next();
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Shefra server running on http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
  });

  const shutdown = () => {
    gameServer.stop();
    io.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start Shefra server:', err);
  process.exit(1);
});
