/**
 * ZIP code -> [lat, lng], split by the first three digits so a visitor only
 * downloads a tiny file. Source: 2025 US Census ZCTA Gazetteer (public domain),
 * via the us-zip-centroids package.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { APIRoute } from 'astro';

let groups: Map<string, Record<string, [number, number]>> | null = null;

function load() {
  if (groups) return groups;
  const csv = fs.readFileSync(path.join(process.cwd(), 'node_modules/us-zip-centroids/data/zip_centroids.csv'), 'utf8');
  groups = new Map();
  for (const line of csv.split('\n').slice(1)) {
    const [zip, lat, lng] = line.trim().split(',');
    if (!/^\d{5}$/.test(zip || '')) continue;
    const key = zip.slice(0, 3);
    if (!groups.has(key)) groups.set(key, {});
    groups.get(key)![zip] = [Number(lat), Number(lng)];
  }
  return groups;
}

export function getStaticPaths() {
  return [...load().keys()].map((prefix) => ({ params: { prefix } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(load().get(String(params.prefix)) || {}), {
    headers: { 'Content-Type': 'application/json' },
  });
