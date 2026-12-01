import { Router } from 'express';
import { getDatabaseHealth } from '../services/healthService.js';

export const healthRoutes = Router();

healthRoutes.get('/live', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

healthRoutes.get('/ready', async (_req, res) => {
  const health = await getDatabaseHealth();
  res.status(health.database === 'connected' ? 200 : 503).json(health);
});
