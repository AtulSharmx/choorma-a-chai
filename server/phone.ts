/** Indian mobile number as 10 digits, or null. Accepts +91 / 0 prefixes, spaces and dashes. (Server and checkout.) */
export function normalizePhone(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const digits = v.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
