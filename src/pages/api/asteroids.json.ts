import type { APIRoute } from 'astro';
import { getAsteroidDataset } from '../../lib/nasa-jpl';

export const GET: APIRoute = async () => {
  const dataset = await getAsteroidDataset();
  return new Response(JSON.stringify(dataset), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
