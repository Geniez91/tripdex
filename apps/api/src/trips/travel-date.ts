/** Trip dates are civil days stored at UTC midnight. */
export function utcToday(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function nextUtcDayStart(day: string): string {
  const midnight = Date.parse(day.slice(0, 10) + 'T00:00:00.000Z');
  return new Date(midnight + 86_400_000).toISOString();
}

export function hasTripStarted(startDate: string, today: string): boolean {
  return Date.parse(startDate) < Date.parse(nextUtcDayStart(today));
}
