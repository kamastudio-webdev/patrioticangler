import {
  PHASE_NAMES,
  RATING_LABELS,
  RATING_RULES,
  addMonths,
  bobbersHtml,
  dayLabel,
  formatTime,
  monthDays,
  monthIndex,
  monthLabel,
  monthPath,
  moonSvg,
  renderGrid,
  renderSummary,
  tzAbbr,
  zoneDate,
  type DayInfo,
  type MonthRef,
  type Phase,
} from '../lib/moon';
import {
  TIDE_MAX_MILES,
  clock,
  fetchTides,
  lookupZip,
  nearestStation,
  noaaStationUrl,
  saveZip,
  savedZip,
  solunarDay,
  tzName,
  type Place,
} from '../lib/local';

interface Config {
  phases: Phase[];
  months: MonthRef[];
  initial: MonthRef;
  followCurrent: boolean;
  tz: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const root = document.querySelector<HTMLElement>('[data-fishcal]');
if (root) init(root);

function init(root: HTMLElement) {
  const cfg: Config = JSON.parse(root.querySelector('[data-config]')!.textContent || '{}');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || cfg.tz;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const grid = $('[data-grid]');
  const title = $('[data-title]');
  const summary = $('[data-summary]');
  const picker = $<HTMLSelectElement>('[data-picker]');
  const tzNote = $('[data-tz]');
  const dayInfo = $('[data-day-info]');
  const local = $('[data-local]');
  const form = $<HTMLFormElement>('[data-zip-form]');
  const zipInput = $<HTMLInputElement>('[data-zip-input]');
  const zipMsg = $('[data-zip-msg]');
  const navs = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-nav]'));

  const first = monthIndex(cfg.months[0]);
  const last = monthIndex(cfg.months[cfg.months.length - 1]);
  const now = zoneDate(Date.now(), tz);
  const inRange = (r: MonthRef) => monthIndex(r) >= first && monthIndex(r) <= last;

  let cur: MonthRef = cfg.initial;
  if (cfg.followCurrent && inRange({ y: now.y, m: now.m })) cur = { y: now.y, m: now.m };
  const isNowMonth = () => cur.y === now.y && cur.m === now.m;
  let selected: number | undefined = isNowMonth() ? now.d : undefined;
  let days: DayInfo[] = [];
  let place: Place | null = null;
  let localToken = 0;

  function render() {
    days = monthDays(cur, cfg.phases, tz);
    grid.innerHTML = renderGrid(cur, days, { today: isNowMonth() ? now.d : undefined, selected });
    summary.innerHTML = renderSummary(cur, days, cfg.phases, tz);
    title.textContent = monthLabel(cur);
    picker.value = String(monthIndex(cur));
    for (const a of navs) {
      const step = Number(a.dataset.nav);
      const target = addMonths(cur, step);
      const label = a.querySelector('.fc-nav-label');
      if (inRange(target)) {
        a.href = monthPath(target);
        a.removeAttribute('aria-disabled');
        if (label) label.textContent = monthLabel(target);
      } else {
        a.removeAttribute('href');
        a.setAttribute('aria-disabled', 'true');
        if (label) label.textContent = '';
      }
    }
    tzNote.textContent = `Dates and times are in ${tzAbbr(Date.now(), tz)}, your device's time zone.`;
    showDay();
  }

  function goTo(target: MonthRef) {
    if (!inRange(target)) return;
    cur = target;
    selected = isNowMonth() ? now.d : undefined;
    render();
  }

  function showDay() {
    const x = days.find((d) => d.d === selected);
    if (!x) {
      dayInfo.innerHTML = '<p class="fc-day-hint">Tap any day on the calendar to see its rating.</p>';
      local.innerHTML = '';
      return;
    }
    const phase = x.phase
      ? `<p class="fc-day-phase">${moonSvg(x.phase.q, 20)} <span>${PHASE_NAMES[x.phase.q]} at ${formatTime(x.phase.t, tz)} ${tzAbbr(x.phase.t, tz)}</span></p>`
      : '';
    dayInfo.innerHTML =
      `<p class="fc-day-date">${esc(dayLabel(cur, x.d))}${isNowMonth() && x.d === now.d ? ' <span class="fc-today-tag">Today</span>' : ''}</p>` +
      `<p class="fc-day-rating"><span class="fc-day-b">${bobbersHtml(x.rating)}</span> <strong>${RATING_LABELS[x.rating]}</strong></p>` +
      `<p class="fc-day-rule small">${RATING_RULES[x.rating]}.</p>` +
      phase;
    renderLocal();
  }

  async function renderLocal() {
    const token = ++localToken;
    if (!place || selected === undefined) {
      local.innerHTML = '';
      return;
    }
    const d = selected;
    const s = solunarDay(cur.y, cur.m, d, place.lat, place.lng);
    const range = (a: number, b: number) => `${clock(a)} – ${clock(b)}`;
    const periods = s.periods
      .map(
        (p) =>
          `<li class="sol-${p.kind}"><span class="sol-kind">${p.kind === 'major' ? 'Major' : 'Minor'}</span><span class="sol-time">${range(p.start, p.end)}</span><span class="sol-what">${p.label}</span></li>`,
      )
      .join('');
    const dayStart = new Date(cur.y, cur.m - 1, d).getTime();
    const head =
      `<p class="loc-where">Near ZIP <strong>${esc(place.zip)}</strong> · ${tzName(dayStart + 12 * 3600000)}</p>` +
      `<dl class="loc-sun"><div><dt>Sunrise</dt><dd>${clock(s.sunrise)}</dd></div><div><dt>Sunset</dt><dd>${clock(s.sunset)}</dd></div>` +
      `<div><dt>Moon lit</dt><dd>${Math.round(s.illumination * 100)}%</dd></div></dl>` +
      `<h4>Moon feeding times</h4><ul class="sol-list">${periods || '<li>No moon events this day.</li>'}</ul>`;
    local.innerHTML = head + '<div class="loc-tides"><p class="small">Checking tides…</p></div>';

    const tidesEl = local.querySelector<HTMLElement>('.loc-tides')!;
    try {
      const st = await nearestStation(place);
      if (token !== localToken) return;
      if (!st) {
        tidesEl.innerHTML = '<p class="small">Tide stations couldn’t be loaded right now.</p>';
        return;
      }
      if (st.miles > TIDE_MAX_MILES) {
        tidesEl.innerHTML = `<h4>Tides</h4><p class="small">The nearest NOAA tide station is ${Math.round(st.miles)} miles away, so tides likely don’t apply where you fish. On lakes and rivers, use the moon times above.</p>`;
        return;
      }
      const dayEnd = new Date(cur.y, cur.m - 1, d + 1).getTime();
      const tides = (await fetchTides(st.id, dayStart, dayEnd)).filter((t) => t.t >= dayStart && t.t < dayEnd);
      if (token !== localToken) return;
      const rows = tides
        .map((t) => `<li><span class="tide-type tide-${t.type}">${t.type === 'H' ? 'High' : 'Low'}</span><span>${clock(t.t)}</span><span class="small">${t.ft.toFixed(1)} ft</span></li>`)
        .join('');
      tidesEl.innerHTML =
        `<h4>Tides</h4><p class="small">${esc(st.name)}${st.state ? `, ${esc(st.state)}` : ''} (${st.miles < 1 ? 'under 1' : Math.round(st.miles)} mi away)</p>` +
        `<ul class="tide-list">${rows || '<li>No tide changes listed for this day.</li>'}</ul>` +
        `<p class="small"><a href="/tide-times/">7-day tides and chart</a> · <a href="${noaaStationUrl(st.id)}" rel="noopener" target="_blank">NOAA station page</a></p>`;
    } catch {
      if (token === localToken) tidesEl.innerHTML = '<h4>Tides</h4><p class="small">NOAA’s tide service didn’t answer. Try again in a minute.</p>';
    }
  }

  async function setZip(zip: string, quiet = false) {
    zipMsg.textContent = quiet ? '' : 'Looking up…';
    const p = await lookupZip(zip).catch(() => null);
    if (!p) {
      if (!quiet) zipMsg.textContent = 'We couldn’t find that ZIP code. Try a nearby one.';
      return;
    }
    place = p;
    saveZip(p.zip);
    zipMsg.textContent = selected === undefined ? 'Saved. Tap a day to see its times.' : '';
    renderLocal();
  }

  grid.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-day]');
    if (!btn) return;
    selected = Number(btn.dataset.day);
    for (const b of grid.querySelectorAll<HTMLButtonElement>('[data-day]')) {
      const on = b === btn;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    showDay();
    if (window.matchMedia('(max-width: 959px)').matches) dayInfo.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  for (const a of navs) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(addMonths(cur, Number(a.dataset.nav)));
    });
  }

  picker.addEventListener('change', () => {
    const i = Number(picker.value);
    goTo({ y: Math.floor(i / 12), m: (i % 12) + 1 });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    setZip(zipInput.value);
  });

  render();
  const z = savedZip();
  if (z) {
    zipInput.value = z;
    setZip(z, true);
  }
}
