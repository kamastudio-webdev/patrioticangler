import { DOW_SHORT, MONTH_NAMES, RATING_LABELS, bobbersHtml, monthDays, zoneDate, type Phase } from '../lib/moon';
import {
  TIDE_MAX_MILES,
  clock,
  fetchTides,
  lookupZip,
  nearestStation,
  noaaStationUrl,
  saveZip,
  savedZip,
  tideHeightAt,
  tzName,
  type Station,
  type Tide,
} from '../lib/local';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DAYS = 7;

const root = document.querySelector<HTMLElement>('[data-tides]');
if (root) init(root);

function init(root: HTMLElement) {
  const cfg: { phases: Phase[] } = JSON.parse(root.querySelector('[data-config]')!.textContent || '{}');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  const form = root.querySelector<HTMLFormElement>('[data-zip-form]')!;
  const input = root.querySelector<HTMLInputElement>('[data-zip-input]')!;
  const msg = root.querySelector<HTMLElement>('[data-zip-msg]')!;
  const out = root.querySelector<HTMLElement>('[data-tide-result]')!;
  let token = 0;

  function dayStarts(): number[] {
    const n = new Date();
    return Array.from({ length: DAYS + 1 }, (_, i) => new Date(n.getFullYear(), n.getMonth(), n.getDate() + i).getTime());
  }

  function ratingFor(ms: number) {
    const z = zoneDate(ms + 12 * 3600000, tz);
    return monthDays({ y: z.y, m: z.m }, cfg.phases, tz).find((d) => d.d === z.d);
  }

  function chart(tides: Tide[], starts: number[]): string {
    const W = 720;
    const H = 230;
    const L = 40;
    const R = 10;
    const T = 30;
    const B = 200;
    const t0 = starts[0];
    const t1 = starts[starts.length - 1];
    const pts: Array<[number, number]> = [];
    for (let t = t0; t <= t1; t += 20 * 60000) {
      const h = tideHeightAt(tides, t);
      if (h !== null) pts.push([t, h]);
    }
    if (pts.length < 2) return '';
    const hs = pts.map((p) => p[1]);
    let lo = Math.floor(Math.min(...hs));
    let hi = Math.ceil(Math.max(...hs));
    if (hi - lo < 1) hi = lo + 1;
    const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    const y = (h: number) => B - ((h - lo) / (hi - lo)) * (B - T);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' ');
    const area = `${line} L${x(pts[pts.length - 1][0]).toFixed(1)} ${B} L${x(pts[0][0]).toFixed(1)} ${B} Z`;
    let grid = '';
    starts.slice(0, -1).forEach((s) => {
      const xs = x(s);
      const xm = x(s + 12 * 3600000);
      const d = new Date(s);
      grid += `<line x1="${xs}" y1="${T - 6}" x2="${xs}" y2="${B}" stroke="#d5dbd6" stroke-width="1"/>`;
      grid += `<text x="${xm}" y="${T - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="#14304a">${DOW_SHORT[d.getDay()]} ${d.getDate()}</text>`;
    });
    const ticks = [lo, (lo + hi) / 2, hi]
      .map((h) => `<text x="${L - 6}" y="${y(h) + 4}" text-anchor="end" font-size="11" fill="#56606b">${Number(h.toFixed(1))} ft</text>`)
      .join('');
    const dots = tides
      .filter((t) => t.t >= t0 && t.t <= t1)
      .map((t) => `<circle cx="${x(t.t).toFixed(1)}" cy="${y(t.ft).toFixed(1)}" r="3.5" fill="${t.type === 'H' ? '#14304a' : '#ffffff'}" stroke="#14304a" stroke-width="1.5"/>`)
      .join('');
    const now = Date.now();
    const nowLine =
      now >= t0 && now <= t1
        ? `<line x1="${x(now)}" y1="${T - 6}" x2="${x(now)}" y2="${B}" stroke="#d7262f" stroke-width="2"/><text x="${x(now) + 4}" y="${B - 6}" font-size="11" font-weight="700" fill="#d7262f">Now</text>`
        : '';
    return (
      `<svg class="tide-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tide chart for the next ${DAYS} days">` +
      `<line x1="${L}" y1="${B}" x2="${W - R}" y2="${B}" stroke="#d5dbd6"/>${grid}${ticks}` +
      `<path d="${area}" fill="#dbe7f1"/><path d="${line}" fill="none" stroke="#14304a" stroke-width="2"/>${dots}${nowLine}` +
      `<text x="${L}" y="${H - 8}" font-size="11" fill="#56606b">Filled dots are high tides, open dots are low tides.</text></svg>`
    );
  }

  async function show(st: Station, zip: string) {
    const my = ++token;
    out.innerHTML = '<p class="small">Loading tides from NOAA…</p>';
    const starts = dayStarts();
    try {
      const tides = await fetchTides(st.id, starts[0], starts[DAYS]);
      if (my !== token) return;
      let cards = '';
      for (let i = 0; i < DAYS; i++) {
        const s = starts[i];
        const e = starts[i + 1];
        const d = new Date(s);
        const r = ratingFor(s);
        const list = tides
          .filter((t) => t.t >= s && t.t < e)
          .map(
            (t) =>
              `<li><span class="tide-type tide-${t.type}">${t.type === 'H' ? 'High' : 'Low'}</span><span>${clock(t.t)}</span><span class="small">${t.ft.toFixed(1)} ft</span></li>`,
          )
          .join('');
        cards +=
          `<div class="tide-card"><div class="tide-day-head"><h3>${i === 0 ? 'Today' : DOW_SHORT[d.getDay()]}, ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getDate()}</h3>` +
          (r ? `<span class="tide-day-b" title="Moon rating: ${RATING_LABELS[r.rating]}">${bobbersHtml(r.rating)}</span>` : '') +
          `</div><ul class="tide-list">${list || '<li>No tide changes listed.</li>'}</ul></div>`;
      }
      const n = Math.round(st.miles);
      const miles = st.miles < 1 ? 'under 1 mile' : `${n} mile${n === 1 ? '' : 's'}`;
      out.innerHTML =
        `<div class="tide-station"><h2>${esc(st.name)}${st.state ? `, ${esc(st.state)}` : ''}</h2>` +
        `<p class="small">Nearest NOAA tide station to ZIP ${esc(zip)}, ${miles} away. Times in ${tzName()}. ` +
        `<a href="${noaaStationUrl(st.id)}" rel="noopener" target="_blank">Station page on NOAA</a> · ` +
        `<a href="/best-fishing-times/">Moon calendar</a></p></div>` +
        `<div class="tide-chart-wrap">${chart(tides, starts)}</div><p class="tide-chart-hint">Swipe the chart to see the whole week.</p>` +
        `<div class="tide-days">${cards}</div>` +
        `<p class="small">Bobbers show the moon rating for each day (5 is best). <a href="/best-fishing-times/">How ratings work</a>.</p>`;
    } catch {
      if (my === token) out.innerHTML = '<p>NOAA’s tide service didn’t answer. Try again in a minute.</p>';
    }
  }

  async function run(zip: string, quiet = false) {
    msg.textContent = quiet ? '' : 'Looking up…';
    const place = await lookupZip(zip).catch(() => null);
    if (!place) {
      if (!quiet) msg.textContent = 'We couldn’t find that ZIP code. Try a nearby one.';
      return;
    }
    saveZip(place.zip);
    const st = await nearestStation(place);
    if (!st) {
      msg.textContent = 'Tide stations couldn’t be loaded right now. Try again in a minute.';
      return;
    }
    msg.textContent = '';
    if (st.miles > TIDE_MAX_MILES) {
      out.innerHTML =
        `<div class="tide-card"><p>The nearest NOAA tide station is <strong>${esc(st.name)}${st.state ? `, ${esc(st.state)}` : ''}</strong>, ${Math.round(st.miles)} miles from ZIP ${esc(place.zip)}. ` +
        `Tides don’t apply to most lakes and rivers that far inland. For freshwater, the <a href="/best-fishing-times/">moon calendar and feeding times</a> are more useful.</p>` +
        `<p><button type="button" class="zip-btn" data-anyway>Show ${esc(st.name)} tides anyway</button></p></div>`;
      out.querySelector('[data-anyway]')?.addEventListener('click', () => show(st, place.zip));
      return;
    }
    show(st, place.zip);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(input.value);
  });

  const z = savedZip();
  if (z) {
    input.value = z;
    run(z, true);
  }
}
