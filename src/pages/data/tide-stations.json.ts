/**
 * NOAA tide prediction stations, fetched when the site is built and trimmed to
 * [id, name, state, lat, lng]. If NOAA can't be reached during a build, this
 * file is an empty list and the page asks NOAA directly instead.
 * Source: NOAA CO-OPS Metadata API (public domain).
 */
import type { APIRoute } from 'astro';

const NOAA = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions';

export const GET: APIRoute = async () => {
  let rows: Array<[string, string, string, number, number]> = [];
  try {
    const r = await fetch(NOAA, { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    rows = (j.stations as Array<Record<string, unknown>>)
      .map((s) => [
        String(s.id),
        String(s.name),
        String(s.state || ''),
        Math.round(Number(s.lat) * 10000) / 10000,
        Math.round(Number(s.lng) * 10000) / 10000,
      ] as [string, string, string, number, number])
      .filter((s) => Number.isFinite(s[3]) && Number.isFinite(s[4]));
    console.log(`[tide-stations] ${rows.length} NOAA stations`);
  } catch (e) {
    console.warn(`[tide-stations] NOAA not reachable during build (${(e as Error).message}); the page will load stations from NOAA in the browser.`);
  }
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } });
};
