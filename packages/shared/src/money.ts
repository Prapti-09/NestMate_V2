/**
 * Fixed-precision INR monetary utilities using integer paise internally.
 */
export function toPaise(amount: string | number): number {
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary amount: ${String(amount)}`);
  }
  return Math.round(num * 100);
}

export function fromPaiseToDecimalString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${rupees}.${String(rem).padStart(2, '0')}`;
}

export function formatInr(amount: string | number): string {
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Splits totalPaise across N shares equally, assigning remainder paise deterministically
 * to the earliest items so the sum always equals totalPaise exactly.
 */
export function splitPaiseEqually(totalPaise: number, count: number): number[] {
  if (count <= 0) throw new Error('Split count must be positive');
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  return Array.from({ length: count }, (_, idx) => (idx < remainder ? base + 1 : base));
}
