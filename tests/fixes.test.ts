/* תיקונים קטנים (גרסה 25) */
import { describe, expect, it } from 'vitest';
import { NOW, TODAY, TOMORROW, VIEWS } from './fixtures/orders';
import { todayTaskCounts } from '../src/features/today/todayTasks';
import { orderTabs } from '../src/data/orderTabs';
import type { OrderView } from '../src/data/store';

describe('משימת "לסגור הזמנות שמועדן עבר"', () => {
  it('אותו מספר כמו בלשונית "פתוחות שעבר מועדן" – גם כשיש הזמנה של היום שהשעה שלה עברה', () => {
    const base = VIEWS.find((o) => o.id === 1001)!;
    // הזמנה של היום ב-08:00 (השעה בבדיקות 10:00), פתוחה
    const todayPast = { ...base, id: 3001, date: TODAY, time: '08:00', status: 'approved' } as OrderView;
    const list = [...VIEWS, todayPast];
    const c = todayTaskCounts(list, NOW, { dueTasks: 0, quoteFollowups: 0, pendingUsers: 0 });
    const t = orderTabs<OrderView>({ orders: list, fetched: [], today: TODAY, tomorrow: TOMORROW, rangeEnd: '9999', from: TODAY, to: TODAY, rangeBad: false, rangeFetch: false, archFetch: false });
    expect(c.yesterday).toBe(t.overdue.length);
    expect(t.overdue.map((o) => o.id)).not.toContain(3001);
  });
});
