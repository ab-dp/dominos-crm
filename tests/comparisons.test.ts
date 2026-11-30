/* שלב 13ג: צפי לסוף החודש, מגמה חודשית, טבלת ההשוואה בדוח, וסכומים יומיים בנעילת חודש */
import { describe, expect, it } from 'vitest';
import { LEGACY, NOW, VIEWS } from './fixtures/orders';
import { FORECAST_FROM_DAY, monthForecast, monthlySeries } from '../src/features/board/boardData';
import { calendarMonth, compare, compareRange, summary } from '../src/features/reports/periodData';
import { dailySums, summarize } from '../src/data/months';
import { revenue } from '../src/data/metrics';
import type { Order } from '../src/data/types';

/* הזמנה מינימלית לבדיקות הסכומים */
const o = (date: string, amount: number, status: Order['status'] = 'delivered') => ({ ...LEGACY[0], id: Number(date.replace(/-/g, '').slice(4)) * 100 + amount % 97, date, amount, qAmount: undefined, status });

describe('צפי לסוף החודש', () => {
  it('לפני היום ה-5 – אין צפי', () => {
    expect(monthForecast([o('2026-11-01', 1000)], new Date(2026, 10, FORECAST_FROM_DAY - 1, 10))).toBeNull();
  });
  it('מה שהיה + לכל יום שנשאר הגבוה מבין הרשום לממוצע לסוג היום', () => {
    // נובמבר 2026: 1.11 ראשון. עד 9.11 (לא כולל): 6 ימי חול, 2 סופ"ש
    const now = new Date(2026, 10, 9, 10);
    const list = [
      o('2026-11-01', 6000), o('2026-11-02', 6000), o('2026-11-03', 6000), o('2026-11-04', 6000), o('2026-11-05', 6000), // חול
      o('2026-11-06', 1000), o('2026-11-07', 1000), // שישי–שבת
      o('2026-11-08', 6000),
      o('2026-11-10', 20000, 'approved'), // רשום מראש – גבוה מהממוצע
      o('2026-11-12', 500, 'approved'),   // רשום מראש – נמוך מהממוצע → הממוצע
      o('2026-11-11', 9999, 'cancelled'), // ביטול – לא נספר
    ];
    const done = 6 * 6000 + 2 * 1000;
    // נשארו 9.11–30.11: 22 ימים. סופ"ש: 13,14,20,21,27,28 = 6; חול = 16 (ביניהם 10.11 עם 20000)
    const expected = done + 6 * 1000 + 15 * 6000 + 20000;
    expect(monthForecast(list, now)).toBe(expected);
    // צפי בהזמנות: כל הזמנה = 1
    expect(monthForecast(list, now, () => 1)).toBe(8 + 6 * 1 + 15 * 1 + 1);
  });
  it('בלי שום הזמנה בעבר – הרשום בלבד', () => {
    expect(monthForecast([o('2026-11-28', 700, 'approved')], new Date(2026, 10, 25, 10))).toBe(700);
  });
});

describe('מגמה חודשית', () => {
  const manual = { '2025-11': 236000, '2025-12': 212000, '2026-10': 247000, '2026-09': 230000 };
  const s = monthlySeries({ manual, live: LEGACY, now: NOW });
  it('12 חודשים, מדצמבר 2025 עד החודש הנוכחי', () => {
    expect(s).toHaveLength(12);
    expect(s[0].ym).toBe('2025-12');
    expect(s[11].ym).toBe('2026-11');
  });
  it('חודש שלם: מול החודש הקודם ומול שנה קודם; חודש חסר – null', () => {
    const oct = s.find((m) => m.ym === '2026-10')!;
    expect(oct.cur?.sum).toBe(247000);
    expect(oct.vsMonth).toBe(7); // מול ספטמבר 230,000
    expect(oct.yearAgo).toBeNull(); // אוקטובר 2025 לא הוזן
    expect(oct.vsYear).toBeNull();
    expect(s[0].yearAgo).toBeNull(); // דצמבר 2024 – לפני נתוני העבר
  });
  it('החודש הנוכחי: חלקי, "עד כה" מול החודש המלא אשתקד ובלי אחוז שינוי', () => {
    const nov = s[11];
    expect(nov.cur?.partial).toBe(true);
    expect(nov.vsYear).toBeNull();
    expect(nov.vsMonth).toBeNull(); // אוקטובר 2026 ידני – אין "אותם ימים"
    expect(nov.ofYear).toBe(Math.round((revenue(LEGACY.filter((x) => x.date.startsWith('2026-11'))) / 236000) * 100));
  });
});

describe('טבלת ההשוואה בדוח', () => {
  it('חודש קלנדרי – שלם, או מתחילתו עד היום', () => {
    expect(calendarMonth('2026-10-01', '2026-10-31', '2026-11-25')).toBe('2026-10');
    expect(calendarMonth('2026-11-01', '2026-11-25', '2026-11-25')).toBe('2026-11');
    expect(calendarMonth('2026-11-02', '2026-11-25', '2026-11-25')).toBeNull();
    expect(calendarMonth('2026-10-01', '2026-10-30', '2026-11-25')).toBeNull();
  });
  it('התקופה הקודמת', () => {
    expect(compareRange('2026-10-01', '2026-10-31', '2026-11-25')).toEqual({ from: '2026-09-01', to: '2026-09-30', label: 'החודש שלפניו' });
    expect(compareRange('2026-11-01', '2026-11-25', '2026-11-25')).toEqual({ from: '2026-10-01', to: '2026-10-25', label: 'אותם ימים בחודש הקודם' });
    expect(compareRange('2026-03-01', '2026-03-31', '2026-11-25').to).toBe('2026-02-28');
    expect(compareRange('2026-11-16', '2026-11-22', '2026-11-25')).toEqual({ from: '2026-11-09', to: '2026-11-15', label: '7 הימים שלפני' });
  });
  it('ערכים, שינוי, ואשתקד רק בהכנסות', () => {
    const cur = LEGACY.filter((x) => x.date.startsWith('2026-11'));
    const prev = LEGACY.filter((x) => x.date.startsWith('2026-10'));
    const t = compare(cur, prev, { prevLabel: 'החודש שלפניו', yearLabel: 'נובמבר 2025', yearSum: 236000, partial: false });
    expect(t.cols.map((c) => c.label)).toEqual(['מדד', 'התקופה', 'החודש שלפניו', 'שינוי', 'נובמבר 2025', 'שינוי מול אשתקד']);
    expect(t.rows[0][1]).toBe(revenue(cur));
    expect(t.rows[0][4]).toBe(236000);
    expect(t.rows.slice(1).every((r) => r[4] === null && r[5] === null)).toBe(true);
    expect(t).toMatchSnapshot();
  });
  it('חודש חלקי – "עד כה", בלי נתון – "אין נתון", ובלי אשתקד – בלי העמודות', () => {
    const cur = LEGACY.filter((x) => x.date.startsWith('2026-11'));
    expect(compare(cur, [], { prevLabel: 'x', yearLabel: 'נובמבר 2025', yearSum: 236000, partial: true }).rows[0][5]).toMatch(/^עד כה \d+%$/);
    expect(compare(cur, [], { prevLabel: 'x', yearLabel: 'נובמבר 2025', yearSum: null, partial: false }).rows[0][4]).toBe('אין נתון');
    expect(compare(cur, [], { prevLabel: 'x', yearLabel: null, yearSum: null, partial: false }).cols).toHaveLength(4);
  });
  it('summary() לא השתנה – אין בו טבלת השוואה', () => {
    expect(summary(VIEWS, '2026-11-01', '2026-11-30').tables.map((t) => t.id)).not.toContain('compare');
  });
});

describe('סכומים יומיים בנעילת חודש', () => {
  it('אותה הגדרה כמו summary.sum, ו-summarize לא השתנה', () => {
    const nov = LEGACY.filter((x) => x.date.startsWith('2026-11'));
    const d = dailySums(nov);
    expect(Math.round(Object.values(d).reduce((a, b) => a + b, 0) * 100) / 100).toBe(summarize(nov).sum);
    expect(Object.keys(summarize(nov))).not.toContain('dailySums');
  });
});
