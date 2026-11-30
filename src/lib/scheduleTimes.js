// Default exit and return times. Keep in sync with server/lib/scheduleTimes.js.
// Duplicated intentionally so each deploy root is self-contained (no cross-root imports).

export const DEFAULT_EXIT_TIME = "06:35";
export const DEFAULT_RETURN_TIME = "12:00";
export const SUNDAY_EXIT_TIME = "07:30";
export const THURSDAY_RETURN_TIME = "11:45";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function weekday(date) {
  if (typeof date !== "string" || !DATE_RE.test(date)) return null;
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getDay();
}

export function defaultExitTime(date) {
  return weekday(date) === 0 ? SUNDAY_EXIT_TIME : DEFAULT_EXIT_TIME;
}

export function defaultReturnTime(date) {
  return weekday(date) === 4 ? THURSDAY_RETURN_TIME : DEFAULT_RETURN_TIME;
}
