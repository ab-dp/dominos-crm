/* סך ההכנסות לחודש (data/monthTotals.ts) – מאיפה כל חודש מגיע, ומה קורה כשחסר */
import { describe, expect, it } from 'vitest';
import { LEGACY, NOW } from './fixtures/orders';
import { FIRST_REAL_MONTH, HISTORY_MONTHS, addMonths, historyOutliers, monthTotal, parseHistoryInput, type TotalsInput } from '../src/data/monthTotals';
import { revenue } from '../src/data/metrics';

const base: TotalsInput = { manual: { '2025-11': 236000, '2026-10': 247000 }, live: LEGACY, now: NOW };

describe('סך הכנסות לחודש', () => {
  it('22 חודשים ידניים: ינואר 2025 – אוקטובר 2026', () => {
    expect(HISTORY_MONTHS).toHaveLength(22);
    expect(HISTORY_MONTHS[0]).toBe('2025-01');
    expect(HISTORY_MONTHS[HISTORY_MONTHS.length - 1]).toBe('2026-10');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
  it('לפני נובמבר 2026 – רק הנתון הידני, גם כשיש הזמנות במערכת', () => {
    expect(monthTotal('2026-10', base)).toEqual({ sum: 247000, source: 'manual', partial: false });
    // באוקטובר 2026 יש הזמנה בנתוני הבדיקה – לא דורסת את הנתון הידני
    expect(LEGACY.some((o) => o.date.startsWith('2026-10'))).toBe(true);
    expect(monthTotal('2025-11', base)?.sum).toBe(236000);
  });
  it('חודש ידני שלא הוזן – null ולא 0', () => {
    expect(monthTotal('2025-03', base)).toBeNull();
    expect(monthTotal('2025-03', { ...base, manual: { '2025-03': Number.NaN } })).toBeNull();
    expect(monthTotal('2025-03', { ...base, manual: { '2025-03': 0 } })).toEqual({ sum: 0, source: 'manual', partial: false });
  });
  it('החודש הנוכחי – מהרשימה החיה, חלקי, בלי ביטולים', () => {
    const t = monthTotal('2026-11', base)!;
    expect(t.source).toBe('live');
    expect(t.partial).toBe(true);
    expect(t.sum).toBe(revenue(LEGACY.filter((o) => o.date.startsWith('2026-11'))));
    expect(LEGACY.some((o) => o.date.startsWith('2026-11') && o.status === 'cancelled')).toBe(true);
  });
  it('חודש עתידי – null', () => {
    expect(monthTotal('2026-12', base)).toBeNull();
  });
  it('מנובמבר 2026, חודש ישן: נעול – מהנעילה; לא נעול – מהזמנות שנטענו; אחרת null', () => {
    const later = { ...base, now: new Date(2027, 2, 10) }; // מרץ 2027 – נובמבר כבר לא בטווח החי
    expect(monthTotal(FIRST_REAL_MONTH, later)).toBeNull();
    expect(monthTotal(FIRST_REAL_MONTH, { ...later, locked: { '2026-11': { sum: 251000 } } })).toEqual({ sum: 251000, source: 'locked', partial: false });
    const nov = LEGACY.filter((o) => o.date.startsWith('2026-11'));
    expect(monthTotal(FIRST_REAL_MONTH, { ...later, fetched: { '2026-11': nov } })).toEqual({ sum: revenue(nov), source: 'fetched', partial: false });
    // החודש הקודם (פברואר) – מהרשימה החיה, לא חלקי
    expect(monthTotal('2027-02', later)).toEqual({ sum: 0, source: 'live', partial: false });
  });
  it('שדה במסך: ריק = לא הוזן, פסיקים של אלפים, עיגול לשקל, טווח', () => {
    expect(parseHistoryInput('')).toBeNull();
    expect(parseHistoryInput('  ')).toBeNull();
    expect(parseHistoryInput('236,000')).toBe(236000);
    expect(parseHistoryInput('₪1,250,400')).toBe(1250400);
    expect(parseHistoryInput('236000.6')).toBe(236001);
    expect(parseHistoryInput('0')).toBe(0);
    expect(parseHistoryInput('abc')).toBe('bad');
    expect(parseHistoryInput('100000000')).toBe('bad');
  });
  it('אזהרה על חודש חריג (פי 3 מהחציון או שליש ממנו)', () => {
    expect(historyOutliers({ '2025-01': 200000, '2025-02': 210000, '2025-03': 2100000, '2025-04': 190000, '2025-05': 20000 })).toEqual(['2025-03', '2025-05']);
    expect(historyOutliers({ '2025-01': 200000, '2025-02': 2000000 })).toEqual([]); // מעט מדי נתונים
  });
});
