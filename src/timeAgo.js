const MONTHS_TO_DAYS = 146097 / 4800;
const DAYS_TO_MONTHS = 4800 / 146097;

/**
 * @param {number} year
 * @returns {boolean}
 */
function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * @param {number} year
 * @param {number} month
 * @returns {number}
 */
function daysInMonth(year, month) {
  const normalized = ((month % 12) + 12) % 12;
  const adjustedYear = year + (month - normalized) / 12;
  return normalized === 1 ? (isLeapYear(adjustedYear) ? 29 : 28) : 31 - ((normalized % 7) % 2);
}

/**
 * Add calendar months in UTC, clamping the day of month like moment's add().
 * @param {number} timeMs
 * @param {number} months
 * @returns {number}
 */
function addMonthsUtc(timeMs, months) {
  const date = new Date(timeMs);
  const targetMonth = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const normalized = ((targetMonth % 12) + 12) % 12;
  const year = date.getUTCFullYear() + Math.floor((targetMonth - normalized) / 12);
  const clampedDay = day < 29 ? day : Math.min(day, daysInMonth(year, normalized));
  return Date.UTC(
    year,
    normalized,
    clampedDay,
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  );
}

/**
 * @param {number} baseMs
 * @param {number} otherMs
 * @returns {{ months: number, milliseconds: number }}
 */
function positiveMomentsDifference(baseMs, otherMs) {
  const base = new Date(baseMs);
  const other = new Date(otherMs);
  let months =
    other.getUTCMonth() -
    base.getUTCMonth() +
    (other.getUTCFullYear() - base.getUTCFullYear()) * 12;
  if (addMonthsUtc(baseMs, months) > otherMs) {
    months -= 1;
  }
  const milliseconds = otherMs - addMonthsUtc(baseMs, months);
  return { months, milliseconds };
}

/**
 * @param {number} baseMs
 * @param {number} otherMs
 * @returns {{ months: number, milliseconds: number }}
 */
function momentsDifference(baseMs, otherMs) {
  if (baseMs < otherMs) {
    return positiveMomentsDifference(baseMs, otherMs);
  }
  const result = positiveMomentsDifference(otherMs, baseMs);
  return { months: -result.months, milliseconds: -result.milliseconds };
}

/**
 * English relative time string matching `moment(timeMs).fromNow()`.
 * @param {number} timeMs Unix timestamp in milliseconds
 * @param {number} [nowMs] Reference time in milliseconds
 * @returns {string}
 */
export function timeAgo(timeMs, nowMs = Date.now()) {
  if (!Number.isFinite(timeMs)) {
    return 'Invalid date';
  }

  const isFuture = timeMs > nowMs;
  const diff = momentsDifference(nowMs, timeMs);
  const milliseconds = Math.abs(diff.milliseconds);
  const months = Math.abs(diff.months);
  const daysFromMonths = Math.round(months * MONTHS_TO_DAYS);

  const seconds = Math.round(daysFromMonths * 86400 + milliseconds / 1000);
  const minutes = Math.round(daysFromMonths * 1440 + milliseconds / 6e4);
  const hours = Math.round(daysFromMonths * 24 + milliseconds / 36e5);
  const days = Math.round(daysFromMonths + milliseconds / 864e5);
  const totalMonths = months + (milliseconds / 864e5) * DAYS_TO_MONTHS;
  const roundedMonths = Math.round(totalMonths);
  const roundedYears = Math.round(totalMonths / 12);

  let text;
  if (seconds <= 44) {
    text = 'a few seconds';
  } else if (seconds < 45) {
    text = `${seconds} seconds`;
  } else if (minutes <= 1) {
    text = 'a minute';
  } else if (minutes < 45) {
    text = `${minutes} minutes`;
  } else if (hours <= 1) {
    text = 'an hour';
  } else if (hours < 22) {
    text = `${hours} hours`;
  } else if (days <= 1) {
    text = 'a day';
  } else if (days < 26) {
    text = `${days} days`;
  } else if (roundedMonths <= 1) {
    text = 'a month';
  } else if (roundedMonths < 11) {
    text = `${roundedMonths} months`;
  } else if (roundedYears <= 1) {
    text = 'a year';
  } else {
    text = `${roundedYears} years`;
  }

  return isFuture ? `in ${text}` : `${text} ago`;
}
