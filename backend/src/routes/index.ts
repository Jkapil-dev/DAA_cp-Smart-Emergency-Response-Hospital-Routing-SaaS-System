import { Router } from 'express';
import { healthRoutes } from './healthRoutes.js';

export const apiRoutes = Router();

apiRoutes.use('/health', healthRoutes);

apiRoutes.get('/info', (_req, res) => {
  res.status(200).json({
    name: 'ResQRoute API',
    version: '1.0.0',
    status: 'backend-foundation',
  });
});
