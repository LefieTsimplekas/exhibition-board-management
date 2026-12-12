import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { BoardError, createBoardStore } from '../shared/board.js';

export function makeApp({ url, key, origins, fetch: customFetch }) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.vary('Origin');
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin && !origins.includes(origin)) return res.status(403).json({ error: 'Origin not allowed.' });
    if (origin) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', express.json({ limit: '16kb' }), async (req, res, next) => {
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '');
    if (!bearer) return res.status(401).json({ error: 'Please sign in.' });
    const authorization = `Bearer ${bearer[1]}`;
    const client = createClient(url, key, {
      global: { headers: { Authorization: authorization }, fetch: customFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.getUser(bearer[1]);
    if (error || !data.user) return res.status(401).json({ error: 'Please sign in again.' });
    req.store = createBoardStore(client);
    next();
  });
  app.get('/api/board', async (req, res) => res.json(await req.store.read()));
  app.post('/api/projects', async (req, res) => res.status(201).json(await req.store.saveProject(req.body)));
  app.patch('/api/projects/:id', async (req, res) => res.json(await req.store.saveProject(req.body, req.params.id)));
  app.get('/api/projects/:id/activity', async (req, res) => res.json(await req.store.readActivity(req.params.id, req.query.from, req.query.until)));
  app.post('/api/records', async (req, res) => res.status(201).json(await req.store.saveRecord(req.body)));
  app.patch('/api/records/:id', async (req, res) => res.json(await req.store.saveRecord(req.body, req.params.id)));
  app.post('/api/tasks', async (req, res) => res.status(201).json(await req.store.saveTask(req.body)));
  app.patch('/api/tasks/:id', async (req, res) => res.json(await req.store.saveTask(req.body, req.params.id)));
  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use((error, _req, res, _next) => {
    if (error instanceof BoardError) return res.status(error.status).json({ error: error.message });
    if (error.status === 413) return res.status(413).json({ error: 'Request is too large.' });
    if (error.status === 400) return res.status(400).json({ error: 'Invalid request.' });
    console.error(error.message);
    res.status(500).json({ error: 'The server could not complete this request.' });
  });
  return app;
}
