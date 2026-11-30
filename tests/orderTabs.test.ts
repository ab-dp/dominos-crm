/* לשוניות מסך ההזמנות (data/orderTabs.ts) */
import { describe, expect, it } from 'vitest';
import { TODAY, TOMORROW, VIEWS } from './fixtures/orders';
import { closedCounts, lateDelivered, orderTabs, type OrderTab, type TabsInput } from '../src/data/orderTabs';
import { onTime } from '../src/data/metrics';
import type { OrderView } from '../src/data/store';

/* הזמנות של היום שכבר נסגרו – אין כאלה בנתוני הבדיקה הקבועים */
const base = VIEWS.find((o) => o.id === 1001)!;
const closedToday: OrderView[] = [
  { ...base, id: 2001, time: '09:00', status: 'delivered', qNumber: 'cs501', qAmount: 400 },
  { ...base, id: 2002, time: '10:00', status: 'cancelled', cancelReason: 'הלקוח ביטל' },
  { ...base, id: 2003, time: '08:00', status: 'delivered', late: { minutes: 20 }, qNumber: 'cs502', qAmount: 400 },
  { ...base, id: 2004, time: '11:00', status: 'partial', partialNote: 'חסרה פיצה', qNumber: 'cs503', qAmount: 400 },
].map((o): OrderView => ({ ...o, date: TODAY } as OrderView));
const ALL = [...VIEWS, ...closedToday];

const tabs = (orders: OrderView[], over: Partial<TabsInput<OrderView>> = {}) => orderTabs<OrderView>({
  orders, fetched: [], today: TODAY, tomorrow: TOMORROW, rangeEnd: '9999', from: '2026-11-01', to: '2026-11-30', rangeBad: false, rangeFetch: false, archFetch: false, ...over,
});
const ids = (l: OrderView[]) => l.map((o) => o.id);

describe('לשוניות ההזמנות', () => {
  it('כל לשונית – אותן הזמנות ובאותו סדר', () => {
    const t = tabs(ALL);
    expect(Object.fromEntries((Object.keys(t) as OrderTab[]).map((k) => [k, ids(t[k])]))).toMatchSnapshot();
  });
  it('היום – פתוחות למעלה, וסגורות של היום ב"נסגרו" (לפי שעה) ולא בארכיון', () => {
    const t = tabs(ALL);
    expect(t.today.every((o) => o.date === TODAY && !['delivered', 'partial', 'cancelled'].includes(o.status))).toBe(true);
    expect(ids(t.todayClosed)).toEqual([2003, 2001, 2002, 2004]);
    expect(ids(t.archive)).not.toEqual(expect.arrayContaining([2001]));
    expect(t.archive.every((o) => o.date !== TODAY)).toBe(true);
  });
  it('בחצות – מה שנסגר אתמול עובר לארכיון, בלי לכתוב כלום להזמנות', () => {
    const t = tabs(ALL, { today: TOMORROW, tomorrow: '2026-11-27' });
    expect(t.todayClosed.map((o) => o.id)).not.toContain(2001);
    expect(ids(t.archive)).toEqual(expect.arrayContaining([2001, 2002, 2003, 2004]));
  });
  it('כל הזמנה סגורה – בדיוק באחד: "נסגרו" של היום או הארכיון', () => {
    const t = tabs(ALL);
    const closed = ALL.filter((o) => ['delivered', 'partial', 'cancelled'].includes(o.status));
    for (const o of closed) expect([t.todayClosed, t.archive].filter((l) => l.includes(o)).length).toBe(1);
  });
  it('"סופקו באיחור" – אותו מספר כמו "איחורים" בבורד ובדוחות, כולל חלקית באיחור', () => {
    const partialLate = { ...closedToday[3], id: 2005, late: { minutes: 0 } } as OrderView;
    const list = [...ALL, partialLate];
    expect(list.filter(lateDelivered).length).toBe(onTime(list).late);
    expect(lateDelivered(partialLate)).toBe(true);
    expect(list.some((o) => o.status === 'cancelled' && o.late && lateDelivered(o))).toBe(false);
  });
  it('הסיכום בפס "נסגרו"', () => {
    expect(closedCounts(closedToday)).toEqual({ delivered: 3, late: 1, cancelled: 1 });
  });
  it('הזמנה מהארכיון שנטענה – הגרסה החיה גוברת', () => {
    const live = { ...closedToday[0], date: '2026-11-20' } as OrderView;
    const stale = { ...live, customerName: 'ישן' };
    const t = tabs([live], { fetched: [stale], archFetch: true });
    expect(t.archive.map((o) => o.customerName)).toEqual([live.customerName]);
  });
  it('טווח לא תקין – ריק', () => {
    expect(tabs(ALL, { rangeBad: true }).range).toEqual([]);
  });
});
