import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.js';

describe('backend HTTP foundation', () => {
  it('returns API information', async () => {
    const response = await request(app).get('/api/info');
    expect(response.status).toBe(200);
    expect(response.body.name).toBe('ResQRoute API');
  });

  it('returns liveness independent of database availability', async () => {
    const response = await request(app).get('/api/health/live');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  it('returns readiness and a database status', async () => {
    const response = await request(app).get('/api/health/ready');
    expect([200, 503]).toContain(response.status);
    expect(['connected', 'unavailable']).toContain(response.body.database);
  });

  it('uses the centralized JSON 404 response', async () => {
    const response = await request(app).get('/api/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
