/**
 * Build-time only: exact moon phase times from Astronomy Engine (MIT), checked
 * against the U.S. Naval Observatory's published phase dates.
 */
import * as Astronomy from 'astronomy-engine';
import { addMonths, DEFAULT_TZ, monthIndex, zoneDate, type MonthRef, type Phase, type Quarter } from './moon';

/** First month that gets its own page. Pages are never removed after this. */
export const CALENDAR_START: MonthRef = { y: 2026, m: 11 };
/** How many months ahead of the build month get pages. */
export const MONTHS_AHEAD = 24;

export function phasesBetween(start: Date, end: Date): Phase[] {
  const out: Phase[] = [];
  let mq = Astronomy.SearchMoonQuarter(start);
  while (mq.time.date < end) {
    out.push({ t: mq.time.date.getTime(), q: mq.quarter as Quarter });
    mq = Astronomy.NextMoonQuarter(mq);
  }
  return out;
}

/** The month the site is being built in (Eastern time). */
export function buildMonth(now = new Date()): MonthRef {
  const z = zoneDate(now.getTime(), DEFAULT_TZ);
  return { y: z.y, m: z.m };
}

/** Every month that gets a page, oldest first. */
export function calendarMonths(now = new Date()): MonthRef[] {
  const last = addMonths(buildMonth(now), MONTHS_AHEAD);
  const out: MonthRef[] = [];
  for (let r = CALENDAR_START; monthIndex(r) <= monthIndex(last); r = addMonths(r, 1)) out.push(r);
  return out;
}

/** All phases needed to rate every calendar month, with a margin on both ends. */
export function calendarPhases(now = new Date()): Phase[] {
  const months = calendarMonths(now);
  const first = addMonths(months[0], -1);
  const last = addMonths(months[months.length - 1], 2);
  return phasesBetween(new Date(Date.UTC(first.y, first.m - 1, 1)), new Date(Date.UTC(last.y, last.m - 1, 1)));
}
