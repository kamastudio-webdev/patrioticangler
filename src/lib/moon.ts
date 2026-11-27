/**
 * Best fishing days by moon phase. Shared by the build (static pages) and the
 * browser (re-render in the visitor's own time zone), so it must not import
 * any Node-only or heavy astronomy code.
 *
 * Rating scale (bobbers), following the Old Farmer's Almanac fishing calendar:
 *   5  New moon and full moon days
 *   4  1 to 2 days before or after a new or full moon
 *   3  3 days before or after a new or full moon, and first/last quarter days
 *   2  1 to 2 days before or after a quarter moon
 *   1  every other day
 */

export type Quarter = 0 | 1 | 2 | 3; // 0 new, 1 first quarter, 2 full, 3 last quarter
export interface Phase {
  /** UTC milliseconds of the exact phase. */
  t: number;
  q: Quarter;
}
export type Rating = 1 | 2 | 3 | 4 | 5;
export interface DayInfo {
  d: number;
  /** 0 = Sunday */
  dow: number;
  rating: Rating;
  phase?: Phase;
}
export interface MonthRef {
  y: number;
  m: number; // 1-12
}

export const DEFAULT_TZ = 'America/New_York';
export const PHASE_NAMES = ['New moon', 'First quarter moon', 'Full moon', 'Last quarter moon'] as const;
export const PHASE_SHORT = ['New', '1st qtr', 'Full', 'Last qtr'] as const;
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const RATING_LABELS: Record<Rating, string> = {
  5: 'Best',
  4: 'Very good',
  3: 'Good',
  2: 'Fair',
  1: 'Slow',
};

export const RATING_RULES: Record<Rating, string> = {
  5: 'New moon or full moon day',
  4: '1 to 2 days before or after a new or full moon',
  3: '3 days from a new or full moon, or a first or last quarter moon day',
  2: '1 to 2 days before or after a quarter moon',
  1: 'Halfway between the phases',
};

/** Calendar date of an instant in a time zone. */
export function zoneDate(ms: number, tz: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(ms));
  const o: Record<string, string> = {};
  for (const p of parts) o[p.type] = p.value;
  return { y: Number(o.year), m: Number(o.month), d: Number(o.day) };
}

/** Whole days since 1970-01-01 for a calendar date (time zone free). */
export function dayNum(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonths(ref: MonthRef, n: number): MonthRef {
  const i = ref.y * 12 + (ref.m - 1) + n;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
}

export function monthIndex(ref: MonthRef): number {
  return ref.y * 12 + ref.m - 1;
}

export function monthSlug(ref: MonthRef): string {
  return `${MONTH_NAMES[ref.m - 1].toLowerCase()}-${ref.y}`;
}

export function monthLabel(ref: MonthRef): string {
  return `${MONTH_NAMES[ref.m - 1]} ${ref.y}`;
}

export function monthPath(ref: MonthRef): string {
  return `/best-fishing-times/${monthSlug(ref)}/`;
}

export function formatTime(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
}

export function tzAbbr(ms: number, tz: string): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
    .formatToParts(new Date(ms))
    .find((x) => x.type === 'timeZoneName');
  return p ? p.value : tz;
}

/** Ratings and phases for every day of a month, as seen in time zone `tz`. */
export function monthDays(ref: MonthRef, phases: Phase[], tz: string): DayInfo[] {
  const pd = phases.map((p) => {
    const z = zoneDate(p.t, tz);
    return { dn: dayNum(z.y, z.m, z.d), p };
  });
  const out: DayInfo[] = [];
  const n = daysInMonth(ref.y, ref.m);
  for (let d = 1; d <= n; d++) {
    const dn = dayNum(ref.y, ref.m, d);
    let toSyzygy = Infinity;
    let toQuarter = Infinity;
    let phase: Phase | undefined;
    for (const x of pd) {
      const diff = Math.abs(dn - x.dn);
      if (x.p.q % 2 === 0) toSyzygy = Math.min(toSyzygy, diff);
      else toQuarter = Math.min(toQuarter, diff);
      if (diff === 0) phase = x.p;
    }
    let rating: Rating = 1;
    if (toSyzygy === 0) rating = 5;
    else if (toSyzygy <= 2) rating = 4;
    else if (toSyzygy === 3 || toQuarter === 0) rating = 3;
    else if (toQuarter <= 2) rating = 2;
    out.push({ d, dow: new Date(Date.UTC(ref.y, ref.m - 1, d)).getUTCDay(), rating, phase });
  }
  return out;
}

/** Phases whose date (in tz) falls inside the month. */
export function phasesInMonth(ref: MonthRef, phases: Phase[], tz: string): Phase[] {
  return phases.filter((p) => {
    const z = zoneDate(p.t, tz);
    return z.y === ref.y && z.m === ref.m;
  });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function moonSvg(q: Quarter, size = 18): string {
  const dark = '#14304a';
  const light = '#fbf3d9';
  const ring = `<circle cx="9" cy="9" r="8" fill="none" stroke="${dark}" stroke-width="1.3"/>`;
  let body = '';
  if (q === 0) body = `<circle cx="9" cy="9" r="8" fill="${dark}"/>`;
  else if (q === 2) body = `<circle cx="9" cy="9" r="8" fill="${light}"/>`;
  else if (q === 1) body = `<circle cx="9" cy="9" r="8" fill="${dark}"/><path d="M9 1a8 8 0 0 1 0 16z" fill="${light}"/>`;
  else body = `<circle cx="9" cy="9" r="8" fill="${dark}"/><path d="M9 1a8 8 0 0 0 0 16z" fill="${light}"/>`;
  return `<svg class="moon" width="${size}" height="${size}" viewBox="0 0 18 18" aria-hidden="true" focusable="false">${body}${ring}</svg>`;
}

export function bobbersHtml(rating: number, cls = 'bb'): string {
  let s = '';
  for (let i = 0; i < rating; i++) {
    s += `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="#pa-bobber"/></svg>`;
  }
  return s;
}

export function dayLabel(ref: MonthRef, d: number): string {
  const dow = new Date(Date.UTC(ref.y, ref.m - 1, d)).getUTCDay();
  return `${DOW_LONG[dow]}, ${MONTH_NAMES[ref.m - 1]} ${d}`;
}

export function renderGrid(ref: MonthRef, days: DayInfo[], opts: { today?: number; selected?: number } = {}): string {
  const lead = days[0].dow;
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="fc-cell fc-empty" aria-hidden="true"></div>';
  for (const x of days) {
    const phase = x.phase ? PHASE_NAMES[x.phase.q] : '';
    const aria = `${dayLabel(ref, x.d)}: ${x.rating} bobber${x.rating > 1 ? 's' : ''}, ${RATING_LABELS[x.rating]}${phase ? `, ${phase}` : ''}`;
    const classes = ['fc-cell', `r${x.rating}`];
    if (opts.today === x.d) classes.push('is-today');
    if (opts.selected === x.d) classes.push('is-selected');
    cells +=
      `<button type="button" class="${classes.join(' ')}" data-day="${x.d}" aria-label="${esc(aria)}"` +
      `${opts.selected === x.d ? ' aria-pressed="true"' : ' aria-pressed="false"'}>` +
      `<span class="fc-num">${x.d}</span>` +
      (x.phase ? `<span class="fc-phase">${moonSvg(x.phase.q, 16)}<span class="fc-phase-name">${PHASE_SHORT[x.phase.q]}</span></span>` : '') +
      `<span class="fc-bobbers">${bobbersHtml(x.rating)}</span>` +
      `<span class="fc-compact">${bobbersHtml(1)}<b>${x.rating}</b></span>` +
      `</button>`;
  }
  const head = DOW_SHORT.map((d) => `<div class="fc-dow" aria-hidden="true">${d}</div>`).join('');
  return `<div class="fc-grid" role="group" aria-label="${esc(monthLabel(ref))} fishing calendar">${head}${cells}</div>`;
}

function joinDays(ref: MonthRef, ds: number[]): string {
  const mon = MONTH_NAMES[ref.m - 1].slice(0, 3);
  // Collapse runs: 7, 8 -> "7–8"
  const runs: string[] = [];
  let i = 0;
  while (i < ds.length) {
    let j = i;
    while (j + 1 < ds.length && ds[j + 1] === ds[j] + 1) j++;
    runs.push(j > i ? `${ds[i]}–${ds[j]}` : `${ds[i]}`);
    i = j + 1;
  }
  return `${mon} ${runs.join(', ')}`;
}

/** Text summary under the calendar: best days and the month's moon phases. */
export function renderSummary(ref: MonthRef, days: DayInfo[], phases: Phase[], tz: string): string {
  const by = (r: Rating) => days.filter((x) => x.rating === r).map((x) => x.d);
  const rows = ([5, 4, 3] as Rating[])
    .filter((r) => by(r).length)
    .map(
      (r) =>
        `<li><span class="fc-sum-b" aria-hidden="true">${bobbersHtml(r)}</span><span><strong>${RATING_LABELS[r]} (${r} bobbers):</strong> ${joinDays(ref, by(r))}</span></li>`,
    )
    .join('');
  const ph = phasesInMonth(ref, phases, tz)
    .map((p) => {
      const z = zoneDate(p.t, tz);
      return `<li>${moonSvg(p.q, 18)}<span><strong>${PHASE_NAMES[p.q]}:</strong> ${DOW_LONG[new Date(Date.UTC(z.y, z.m - 1, z.d)).getUTCDay()]}, ${MONTH_NAMES[z.m - 1]} ${z.d} at ${formatTime(p.t, tz)} ${tzAbbr(p.t, tz)}</span></li>`;
    })
    .join('');
  return (
    `<div class="fc-sum-col"><h3>Best days in ${esc(monthLabel(ref))}</h3><ul class="fc-sum">${rows}</ul></div>` +
    `<div class="fc-sum-col"><h3>Moon phases</h3><ul class="fc-sum fc-phases">${ph}</ul></div>`
  );
}

/** One-sentence summary used in page descriptions and intros. */
export function bestDaysSentence(ref: MonthRef, days: DayInfo[], phases: Phase[], tz: string): string {
  const parts = phasesInMonth(ref, phases, tz)
    .filter((p) => p.q % 2 === 0)
    .map((p) => {
      const z = zoneDate(p.t, tz);
      return `${MONTH_NAMES[z.m - 1]} ${z.d} (${p.q === 0 ? 'new moon' : 'full moon'})`;
    });
  if (!parts.length) return `No new or full moon falls in ${monthLabel(ref)}.`;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `The best fishing days in ${monthLabel(ref)} by the moon are ${list}, plus the two days on either side of each.`;
}
