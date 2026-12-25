import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GameRateLimiter } from './src/game/rateLimit.ts';
import { SantaDatabase } from './src/server/db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.SANTA_DB_PATH || path.join(__dirname, 'data', 'global-santa.db');

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const db = new SantaDatabase(DB_PATH);
  const rateLimiter = new GameRateLimiter();

  // Support standard JSON and text/plain JSON payloads from navigator.sendBeacon
  app.use(express.json({ limit: '64kb' }));
  app.use(express.text({ type: 'text/plain', limit: '64kb' }));
  app.use((req, _res, next) => {
    if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
      try {
        req.body = JSON.parse(req.body);
      } catch {
        // leave as string
      }
    }
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function getOnlineCount(): number {
    let count = 0;
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        count++;
      }
    }
    return count;
  }

  function broadcast(payload: unknown): void {
    const data = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  wss.on('connection', (socket) => {
    const snapshot = db.getWorldSnapshot(getOnlineCount());
    socket.send(JSON.stringify({ type: 'world:init', snapshot }));
    broadcast({ type: 'presence:update', onlinePlayers: getOnlineCount() });

    socket.on('close', () => {
      broadcast({ type: 'presence:update', onlinePlayers: getOnlineCount() });
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: getOnlineCount() });
  });

  app.get('/api/state', (_req, res) => {
    res.json(db.getWorldSnapshot(getOnlineCount()));
  });

  app.get('/api/player/:id', (req, res) => {
    const player = db.getPlayer(req.params.id);
    if (!player) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }
    res.json({ player });
  });

  app.post('/api/player', (req, res) => {
    try {
      const { id, name, countryCode } = req.body ?? {};
      const player = db.upsertPlayer({
        id: typeof id === 'string' ? id : undefined,
        name: typeof name === 'string' ? name : '',
        countryCode: typeof countryCode === 'string' ? countryCode : '',
      });
      broadcast({
        type: 'world:update',
        snapshot: db.getWorldSnapshot(getOnlineCount()),
        flight: null,
      });
      res.json({ player });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to save player.';
      res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/player/:id', (req, res) => {
    try {
      const { name, countryCode } = req.body ?? {};
      const player = db.updatePlayer(req.params.id, {
        name: typeof name === 'string' ? name : undefined,
        countryCode: typeof countryCode === 'string' ? countryCode : undefined,
      });
      res.json({ player });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to update player.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/taps', (req, res) => {
    try {
      const { playerId, countryCode, deltaVotes, tapCount, bestCombo } = req.body ?? {};
      if (typeof playerId !== 'string' || typeof countryCode !== 'string') {
        res.status(400).json({ error: 'Missing playerId or countryCode.' });
        return;
      }
      const parsedDelta = Number(deltaVotes);
      if (!Number.isFinite(parsedDelta) || parsedDelta < 1) {
        res.status(400).json({ error: 'Invalid deltaVotes.' });
        return;
      }
      const parsedCombo = Number.isFinite(Number(bestCombo)) ? Number(bestCombo) : 1;
      const parsedTapCount = Number.isFinite(Number(tapCount))
        ? Math.max(1, Math.floor(Number(tapCount)))
        : Math.max(1, Math.ceil(parsedDelta / Math.max(1, Math.min(5, parsedCombo))));

      const playerLimit = rateLimiter.checkAndRecordTaps(
        `player:${playerId}`,
        parsedTapCount,
        parsedDelta,
        parsedCombo
      );
      const ipKey = `ip:${req.ip || 'unknown'}`;
      const ipLimit = rateLimiter.checkAndRecordTaps(
        ipKey,
        parsedTapCount,
        parsedDelta,
        parsedCombo
      );

      if (!playerLimit.allowed || !ipLimit.allowed) {
        res.status(429).json({
          error: playerLimit.reason || ipLimit.reason || 'Slow down! Too many taps too quickly.',
        });
        return;
      }

      const acceptedVotes = Math.min(playerLimit.acceptedVotes, ipLimit.acceptedVotes);

      const result = db.recordTapBatch({
        playerId,
        countryCode,
        deltaVotes: acceptedVotes,
        bestCombo: parsedCombo,
        onlinePlayers: getOnlineCount(),
      });

      broadcast({
        type: 'world:update',
        snapshot: result.snapshot,
        flight: result.flight,
      });

      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to record taps.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/chat/:countryCode', (req, res) => {
    try {
      const chat = db.getCountryChat(req.params.countryCode);
      res.json(chat);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to load chat.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/chat/:countryCode', (req, res) => {
    try {
      const { playerId, message } = req.body ?? {};
      if (typeof playerId !== 'string' || typeof message !== 'string') {
        res.status(400).json({ error: 'Missing playerId or message.' });
        return;
      }

      const chatLimit = rateLimiter.checkAndRecordChat(`chat:${playerId}`);
      if (!chatLimit.allowed) {
        res.status(429).json({
          error: chatLimit.reason || 'Please wait a moment before sending another message.',
        });
        return;
      }

      const result = db.postChatMessage({
        countryCode: req.params.countryCode,
        playerId,
        message,
      });

      broadcast({
        type: 'chat:update',
        countryCode: result.countryCode,
        count: result.count,
        messages: result.messages,
        created: result.created,
      });

      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to post message.';
      res.status(400).json({ error: msg });
    }
  });

  function resolveOrigin(req: express.Request): string {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, '');
    }
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string'
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.get('host');
    const host = typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : `localhost:${PORT}`;
    return `${proto}://${host}`;
  }

  app.get('/robots.txt', (req, res) => {
    const origin = resolveOrigin(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveOrigin(req);
    const lastmod = new Date().toISOString().split('T')[0];
    res.type('application/xml').send(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url>',
        `    <loc>${origin}/</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        '    <changefreq>hourly</changefreq>',
        '    <priority>1.0</priority>',
        '  </url>',
        '</urlset>',
        '',
      ].join('\n')
    );
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    const distIndexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const origin = resolveOrigin(req);
      const html = distIndexHtml.replaceAll('https://xclaus.com', origin);
      res.type('html').send(html);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const origin = resolveOrigin(req);
        res.type('html').send(transformed.replaceAll('https://xclaus.com', origin));
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`xClaus server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start xClaus server:', err);
  process.exit(1);
});
