// Date helpers. Dates are plain YYYY-MM-DD text. Weeks run Saturday to Friday.
const MS = 864e5;
const U = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const S = n => new Date(n).toISOString().slice(0, 10);
export const add = (s, n) => S(U(s) + n * MS);
export const diff = (a, b) => Math.round((U(b) - U(a)) / MS);
export const weekOf = s => add(s, -((new Date(U(s)).getUTCDay() + 1) % 7));
export const show = (s, o) => new Date(U(s)).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });

// Nepali (Bikram Sambat) month lengths. 1 Baisakh 2080 is 14 April 2023.
const BS0 = 2080, BSDAY = '2023-04-14';
const BS = ['31,32,31,32,31,30,30,30,29,29,30,30', '31,32,31,32,31,30,30,30,29,30,29,31', '31,31,32,31,31,31,30,29,30,29,30,30', '31,31,32,31,31,31,30,29,30,29,30,30', '31,31,32,31,31,30,30,30,29,30,30,30', '31,32,31,32,30,31,30,30,29,30,30,30', '30,32,31,32,31,30,30,30,29,30,30,30', '31,31,32,31,31,31,30,30,29,30,30,30', '30,31,32,32,30,31,30,30,29,30,30,30', '30,32,31,32,31,30,30,30,29,30,30,30'].map(r => r.split(',').map(Number));
export const MONTHS = ['Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
export function toBS(s) {
  let n = diff(BSDAY, s);
  if (n < 0) return null;
  for (let y = 0; y < BS.length; y++) for (let m = 0; m < 12; m++) { if (n < BS[y][m]) return { y: BS0 + y, m, d: n + 1, last: BS[y][m] }; n -= BS[y][m]; }
  return null;
}

// Does this entry fall on this day? Short months use their last day.
export function falls(e, day) {
  if (day < e.date) return false;
  if (!e.repeat) return e.date === day;
  if (e.repeat === 'day') return true;
  if (e.repeat === 'week') return diff(e.date, day) % 7 === 0;
  if (e.repeat === 'year') { const last = e.date.slice(5) === '02-29' && day.slice(5) === '02-28' && add(day, 1).slice(8) === '01'; return last || e.date.slice(5) === day.slice(5); }
  if (e.repeat === 'nepali') { const a = toBS(e.date), b = toBS(day); return !!a && !!b && b.d === Math.min(a.d, b.last); }
  const last = +add(add(day.slice(0, 8) + '28', 4).slice(0, 8) + '01', -1).slice(8);
  return +day.slice(8) === Math.min(+e.date.slice(8), last);
}
// Next day it is still due. A missed day stays due until you tick it, or until its next one comes round.
const LATE = { day: 0, week: 6 };
export function next(e, today) {
  const done = new Set(e.done || []), from = add(today, -(LATE[e.repeat] ?? 31));
  let d = e.repeat && from > e.date ? from : e.date;
  for (let i = 0; i < 800; i++, d = add(d, 1)) if (falls(e, d) && !done.has(d)) return d; else if (!e.repeat) return null;
  return null;
}
