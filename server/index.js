import { makeApp } from './app.js';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, API_ORIGINS = 'http://localhost:5173',
  API_HOST = '127.0.0.1', PORT = '3001' } = process.env;
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY before starting Express.');
}
if (!SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')) {
  throw new Error('Use a Supabase publishable key.');
}
const origins = API_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
const port = Number(PORT);
makeApp({ url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY, origins })
  .listen(port, API_HOST, () => console.log(`Exhibition Board API on ${API_HOST}:${port}`));
