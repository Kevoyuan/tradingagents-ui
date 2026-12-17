// Form values are calendar dates in the browser's timezone, not UTC instants.
export function localToday(now = new Date()): string {
  const twoDigits = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
}
