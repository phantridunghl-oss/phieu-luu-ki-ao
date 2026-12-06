import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { balanceConfig, computeDamage, MAX_LEVEL } from '@plka/shared';
import { ThienCungRoom } from './rooms/ThienCungRoom';

const PORT = Number(process.env.PORT ?? 2567);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? '*';

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    game: 'Phiêu Lưu Kì Ảo',
    dataVersion: balanceConfig.dataVersion,
    maxLevel: MAX_LEVEL,
  });
});

app.post('/api/balance/simulate', (req, res) => {
  const { attackerLevel, targetLevel, skillCoeffBps, ignoreOneSuppression } = req.body ?? {};
  const result = computeDamage({
    attackerLevel: Number(attackerLevel ?? 1),
    targetLevel: Number(targetLevel ?? 1),
    skillCoeffBps: Number(skillCoeffBps ?? 10000),
    ignoreOneSuppression: Boolean(ignoreOneSuppression),
  });
  res.json(result);
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

gameServer.define('thien_cung', ThienCungRoom);

httpServer.listen(PORT, () => {
  console.log(`[PLKA Server] Listening on http://localhost:${PORT}`);
});
