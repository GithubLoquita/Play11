import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/api/routes.ts';
import { getMatchSnapshot } from './src/modules/scoring/scoring.service.ts';
import { runSeed } from './src/db/seed.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);

  // Socket.IO with match room isolation & reconnect recovery
  const io = new SocketIOServer(server, {
    path: '/socket.io/',
    cors: {
      origin: true,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.on('connection', (socket) => {
    socket.on('match:join', async (matchId: unknown) => {
      if (typeof matchId !== 'string' || matchId.length < 10) return;
      const room = `match:${matchId}`;
      socket.join(room);
      try {
        const snapshot = await getMatchSnapshot(matchId);
        if (snapshot) {
          socket.emit('match:score_updated', snapshot);
        }
      } catch (err) {
        console.error('Socket snapshot sync error:', err);
      }
    });

    socket.on('match:leave', (matchId: unknown) => {
      if (typeof matchId === 'string') {
        socket.leave(`match:${matchId}`);
      }
    });
  });

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  // Mount REST API v1
  app.use('/api/v1', createApiRouter(io));

  // API 404 fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        watch: null,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Trigger non-blocking idempotent dev seed strictly if DB is empty
  if (!isProduction) {
    setTimeout(() => {
      runSeed().catch((err) => {
        console.error('Background seed check skipped:', err instanceof Error ? err.message : err);
      });
    }, 1500);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PLAY11 server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start PLAY11 server:', err);
  process.exit(1);
});
