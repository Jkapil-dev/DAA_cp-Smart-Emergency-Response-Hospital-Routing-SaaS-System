import { prisma } from '../config/prisma.js';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  database: 'connected' | 'unavailable';
  timestamp: string;
}

export async function getDatabaseHealth(): Promise<HealthStatus> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    };
  } catch (error) {
    console.error('[ResQRoute] Database health check failed.', error);
    return {
      status: 'degraded',
      database: 'unavailable',
      timestamp: new Date().toISOString(),
    };
  }
}
