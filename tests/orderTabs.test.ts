/* לשוניות מסך ההזמנות (data/orderTabs.ts) */
import { describe, expect, it } from 'vitest';
import { TODAY, TOMORROW, VIEWS } from './fixtures/orders';
import { orderTabs, type OrderTab, type TabsInput } from '../src/data/orderTabs';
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
  it('היום – רק פתוחות; סגורות של היום בארכיון', () => {
    const t = tabs(ALL);
    expect(t.today.every((o) => o.date === TODAY && !['delivered', 'partial', 'cancelled'].includes(o.status))).toBe(true);
    expect(ids(t.archive)).toEqual(expect.arrayContaining([2001, 2002, 2003, 2004]));
  });
  it('הזמנה מהארכיון שנטענה – הגרסה החיה גוברת', () => {
    const live = closedToday[0];
    const stale = { ...live, customerName: 'ישן' };
    const t = tabs([live], { fetched: [stale], archFetch: true });
    expect(t.archive.map((o) => o.customerName)).toEqual([live.customerName]);
  });
  it('טווח לא תקין – ריק', () => {
    expect(tabs(ALL, { rangeBad: true }).range).toEqual([]);
  });
});
