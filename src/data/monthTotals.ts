/* סך ההכנסות לחודש – מקור אחד לכל ההשוואות (מסך "נתוני עבר", ובשלב 13ג הבורד והדוח).
   עד אוקטובר 2026 – רק נתוני העבר שהמנהל הזין בהגדרות (settings/monthHistory). מנובמבר 2026 – נתוני אמת:
   החודש הנוכחי והקודם מהרשימה החיה, חודש נעול מהסיכום שנשמר בנעילה, וחודש ישן שלא ננעל – מהזמנות שנטענו לפי דרישה.
   חודש חסר = null, לא 0. ההגדרה זהה בכל המקורות: סכום Q, ואם לא הוקלד – הסכום לחיוב, כולל מע"מ ודמי משלוח, בלי ביטולים. */
import { revenue } from './metrics';
import { cleanAmount } from '../lib/format';
import type { Order } from './types';

export const FIRST_REAL_MONTH = '2026-11';
export const HISTORY_FROM = '2025-01';

/* 'YYYY-MM' + n חודשים */
export function addMonths(ym: string, n: number) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
export const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/* 22 החודשים שמוזנים ידנית: ינואר 2025 – אוקטובר 2026. אותה רשימה בדיוק בכללי Firestore (validMonthHistory). */
export const HISTORY_MONTHS: string[] = (() => {
  const out: string[] = [];
  for (let m = HISTORY_FROM; m < FIRST_REAL_MONTH; m = addMonths(m, 1)) out.push(m);
  return out;
})();
export const HISTORY_MAX = 100_000_000;

export type MonthTotal = { sum: number; source: 'manual' | 'live' | 'locked' | 'fetched'; partial: boolean };

export type TotalsInput = {
  manual: Record<string, number>;              // settings/monthHistory.months
  locked?: Record<string, { sum: number }>;     // months/{ym}.summary של חודשים נעולים
  live: Pick<Order, 'date' | 'status' | 'qAmount' | 'amount'>[]; // הרשימה החיה (מתחילת החודש הקודם)
  fetched?: Record<string, Pick<Order, 'date' | 'status' | 'qAmount' | 'amount'>[]>; // חודשים ישנים שנטענו לפי דרישה
  now: Date;
};

export function monthTotal(ym: string, i: TotalsInput): MonthTotal | null {
  const cur = ymOf(i.now);
  if (ym > cur) return null;
  // לפני נובמבר 2026 – רק הנתון הידני; נתוני אמת חלקיים מהתקופה הזו לא דורסים אותו
  if (ym < FIRST_REAL_MONTH) {
    const v = i.manual[ym];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? { sum: v, source: 'manual', partial: false } : null;
  }
  const inMonth = (list: TotalsInput['live']) => list.filter((o) => o.date.slice(0, 7) === ym);
  // החודש הנוכחי והקודם – תמיד מהרשימה החיה (גם אם החודש הקודם כבר ננעל, הסכום זהה; כך רואים תיקונים מיד)
  if (ym >= addMonths(cur, -1)) return { sum: revenue(inMonth(i.live)), source: 'live', partial: ym === cur };
  const lock = i.locked?.[ym];
  if (lock && typeof lock.sum === 'number') return { sum: lock.sum, source: 'locked', partial: false };
  const f = i.fetched?.[ym];
  if (f) return { sum: revenue(inMonth(f)), source: 'fetched', partial: false };
  return null;
}

/* שדה במסך "נתוני עבר": ריק = לא הוזן (null), אחרת מספר שלם בשקלים בטווח, או 'bad' */
export function parseHistoryInput(text: string): number | null | 'bad' {
  if (!text.trim()) return null;
  const norm = cleanAmount(text);
  if (!norm) return 'bad';
  const v = Math.round(Number(norm));
  return Number.isFinite(v) && v >= 0 && v < HISTORY_MAX ? v : 'bad';
}

/* אזהרה בלי חסימה: חודש שגדול פי 3 מהחציון או קטן משליש ממנו – כנראה אפס חסר או מיותר */
export function historyOutliers(months: Record<string, number>): string[] {
  const vals = Object.values(months).filter((v) => v > 0).sort((a, b) => a - b);
  if (vals.length < 4) return [];
  const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
  return Object.entries(months).filter(([, v]) => v > mid * 3 || v < mid / 3).map(([k]) => k).sort();
}

export const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
/* "נובמבר 2025"; short – "נוב׳ 25" לציר של גרף */
export const monthName = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const SHORT = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
export const monthShort = (ym: string) => SHORT[Number(ym.slice(5, 7)) - 1];
