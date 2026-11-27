/**
 * Browser-only helpers for the "your spot" tools: ZIP lookup, nearest NOAA tide
 * station, tide predictions, and sun/moon (solunar) times. All times returned are
 * UTC milliseconds; callers format them in the visitor's own time zone.
 *
 * Privacy: the ZIP code stays in the browser. Lookups load a small file from this
 * site (/data/zip/<first 3 digits>.json). NOAA only receives a station ID.
 */
import * as SunCalcModule from 'suncalc';

// suncalc is an old CommonJS/UMD module; depending on the bundler it arrives as the
// namespace itself or under .default.
const SunCalc: typeof import('suncalc') =
  ((SunCalcModule as unknown as { default?: typeof import('suncalc') }).default ?? SunCalcModule) as typeof import('suncalc');

export interface Place {
  zip: string;
  lat: number;
  lng: number;
}
export interface Station {
  id: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  miles: number;
}
export interface Tide {
  t: number;
  type: 'H' | 'L';
  ft: number;
}
export interface Period {
  kind: 'major' | 'minor';
  label: string;
  start: number;
  end: number;
}
export interface SolunarDay {
  sunrise?: number;
  sunset?: number;
  moonrise?: number;
  moonset?: number;
  illumination: number;
  periods: Period[];
}

/** Stations farther than this from the ZIP are treated as "not near the coast". */
export const TIDE_MAX_MILES = 40;

const ZIP_KEY = 'pa-zip';
const NOAA_STATIONS = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions';
const NOAA_DATA = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

export function savedZip(): string {
  try {
    return localStorage.getItem(ZIP_KEY) || '';
  } catch {
    return '';
  }
}

export function saveZip(zip: string): void {
  try {
    localStorage.setItem(ZIP_KEY, zip);
  } catch {
    /* storage blocked: fine, they just retype it */
  }
}

export async function lookupZip(raw: string): Promise<Place | null> {
  const zip = raw.trim();
  if (!/^\d{5}$/.test(zip)) return null;
  const r = await fetch(`/data/zip/${zip.slice(0, 3)}.json`);
  if (!r.ok) return null;
  const j = (await r.json()) as Record<string, [number, number]>;
  const c = j[zip];
  return c ? { zip, lat: c[0], lng: c[1] } : null;
}

type StationRow = [string, string, string, number, number];
let stationsP: Promise<StationRow[]> | null = null;

function loadStations(): Promise<StationRow[]> {
  if (!stationsP) {
    stationsP = fetch('/data/tide-stations.json')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
      .then((rows: StationRow[]) => {
        if (rows.length) return rows;
        // Build-time copy missing: ask NOAA directly (larger download).
        return fetch(NOAA_STATIONS)
          .then((r) => r.json())
          .then((j) =>
            (j.stations as Array<Record<string, unknown>>).map(
              (s) => [String(s.id), String(s.name), String(s.state || ''), Number(s.lat), Number(s.lng)] as StationRow,
            ),
          );
      })
      .catch(() => {
        stationsP = null;
        return [];
      });
  }
  return stationsP;
}

export function milesBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function nearestStation(p: Place): Promise<Station | null> {
  const rows = await loadStations();
  let best: Station | null = null;
  for (const [id, name, state, lat, lng] of rows) {
    const miles = milesBetween(p.lat, p.lng, lat, lng);
    if (!best || miles < best.miles) best = { id, name, state, lat, lng, miles };
  }
  return best;
}

export function noaaStationUrl(id: string): string {
  return `https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=${encodeURIComponent(id)}`;
}

const ymd = (d: Date) =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;

/** High and low tides between two instants (NOAA predictions, feet above MLLW). */
export async function fetchTides(stationId: string, from: number, to: number): Promise<Tide[]> {
  const params = new URLSearchParams({
    product: 'predictions',
    application: 'patrioticangler.com',
    begin_date: ymd(new Date(from - 86400000)),
    end_date: ymd(new Date(to + 86400000)),
    datum: 'MLLW',
    station: stationId,
    time_zone: 'gmt',
    units: 'english',
    interval: 'hilo',
    format: 'json',
  });
  const r = await fetch(`${NOAA_DATA}?${params}`);
  const j = await r.json();
  if (!j.predictions) throw new Error((j.error && j.error.message) || 'NOAA returned no tide predictions');
  return (j.predictions as Array<{ t: string; v: string; type: string }>)
    .map((p) => {
      const [date, time] = p.t.split(' ');
      const [Y, M, D] = date.split('-').map(Number);
      const [h, mi] = time.split(':').map(Number);
      return { t: Date.UTC(Y, M - 1, D, h, mi), type: (p.type === 'H' ? 'H' : 'L') as 'H' | 'L', ft: Number(p.v) };
    })
    .filter((x) => x.t >= from - 12 * 3600000 && x.t <= to + 12 * 3600000);
}

/**
 * Sun and moon times for one calendar day in the visitor's time zone.
 * Major periods: 2 hours centered on the moon passing overhead or underfoot.
 * Minor periods: 1 hour centered on moonrise and moonset.
 */
export function solunarDay(y: number, m: number, d: number, lat: number, lng: number): SolunarDay {
  const t0 = new Date(y, m - 1, d).getTime();
  const t1 = new Date(y, m - 1, d + 1).getTime();
  const sun = SunCalc.getTimes(new Date(y, m - 1, d, 12), lat, lng);
  const moon = SunCalc.getMoonTimes(new Date(y, m - 1, d), lat, lng);

  const step = 2 * 60000;
  const alt = (t: number) => SunCalc.getMoonPosition(new Date(t), lat, lng).altitude;
  const over: number[] = [];
  const under: number[] = [];
  let a0 = alt(t0 - 2 * step);
  let a1 = alt(t0 - step);
  for (let t = t0; t <= t1 + step; t += step) {
    const a2 = alt(t);
    const mid = t - step;
    if (mid >= t0 && mid < t1) {
      if (a1 > a0 && a1 >= a2) over.push(mid);
      if (a1 < a0 && a1 <= a2) under.push(mid);
    }
    a0 = a1;
    a1 = a2;
  }

  const H = 3600000;
  const periods: Period[] = [
    ...over.map((c) => ({ kind: 'major' as const, label: 'Moon overhead', start: c - H, end: c + H })),
    ...under.map((c) => ({ kind: 'major' as const, label: 'Moon underfoot', start: c - H, end: c + H })),
  ];
  const valid = (x: Date | undefined) => (x && !Number.isNaN(x.getTime()) ? x.getTime() : undefined);
  const rise = valid(moon.rise);
  const set = valid(moon.set);
  if (rise) periods.push({ kind: 'minor', label: 'Moonrise', start: rise - H / 2, end: rise + H / 2 });
  if (set) periods.push({ kind: 'minor', label: 'Moonset', start: set - H / 2, end: set + H / 2 });
  periods.sort((a, b) => a.start - b.start);

  return {
    sunrise: valid(sun.sunrise),
    sunset: valid(sun.sunset),
    moonrise: rise,
    moonset: set,
    illumination: SunCalc.getMoonIllumination(new Date(y, m - 1, d, 12)).fraction,
    periods,
  };
}

export const localTz = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';

export function clock(ms: number | undefined): string {
  if (ms === undefined) return '—';
  return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function tzName(ms = Date.now()): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date(ms)).find((x) => x.type === 'timeZoneName');
  return p ? p.value : '';
}

/** Smooth tide curve between highs and lows (cosine interpolation). */
export function tideHeightAt(tides: Tide[], t: number): number | null {
  for (let i = 0; i < tides.length - 1; i++) {
    const a = tides[i];
    const b = tides[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (t - a.t) / (b.t - a.t);
      return a.ft + ((b.ft - a.ft) * (1 - Math.cos(Math.PI * f))) / 2;
    }
  }
  return null;
}
