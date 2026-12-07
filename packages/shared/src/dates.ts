/**
 * Date intervals across NestMate 2.0 follow [startDate, endDate):
 * startDate is inclusive, endDate is exclusive.
 * Two intervals [aStart, aEnd) and [bStart, bEnd) overlap iff aStart < bEnd && bStart < aEnd.
 */
export function toUtcDateOnly(input: string | Date): Date {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date input: ${String(input)}`);
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function formatDateOnly(d: Date): string {
  return toUtcDateOnly(d).toISOString().slice(0, 10);
}

export function addDaysUtc(d: Date, days: number): Date {
  const base = toUtcDateOnly(d);
  base.setUTCDate(base.getUTCDate() + days);
  return base;
}

export function addMonthsUtc(d: Date, months: number): Date {
  const base = toUtcDateOnly(d);
  const day = base.getUTCDate();
  base.setUTCDate(1);
  base.setUTCMonth(base.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
  ).getUTCDate();
  base.setUTCDate(Math.min(day, lastDayOfTargetMonth));
  return base;
}

export function doIntervalsOverlap(
  aStart: string | Date,
  aEnd: string | Date,
  bStart: string | Date,
  bEnd: string | Date,
): boolean {
  const as = toUtcDateOnly(aStart).getTime();
  const ae = toUtcDateOnly(aEnd).getTime();
  const bs = toUtcDateOnly(bStart).getTime();
  const be = toUtcDateOnly(bEnd).getTime();
  if (ae <= as || be <= bs) {
    throw new Error('Date interval end must be strictly after start');
  }
  return as < be && bs < ae;
}
