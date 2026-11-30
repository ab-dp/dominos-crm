/* לשוניות מסך ההזמנות – פונקציה טהורה, כדי שאפשר יהיה לבדוק אותה (tests/orderTabs.test.ts).
   היום · מחר · עתידיות (כל מה שאחרי היום, כולל מחר) · פתוחות שעבר מועדן · לפי תאריכים (כל טווח, גם עתידי וגם ארכיון) · ארכיון. */
import { CLOSED, type Order } from './types';
import { HEALTH_RANK, type Health } from '../rules-engine/health';

export type OrderTab = 'today' | 'tomorrow' | 'future' | 'overdue' | 'range' | 'archive';
type Row = Order & { health: Health };

export const byTime = (a: Order, b: Order) => (a.date + a.time).localeCompare(b.date + b.time);
export const urgentFirst = (a: Row, b: Row) => HEALTH_RANK[b.health] - HEALTH_RANK[a.health] || byTime(a, b);

export type TabsInput<T extends Row> = {
  orders: T[];        // הרשימה החיה
  fetched: T[];       // מה שנטען מהארכיון (טווח או "טען חודש קודם")
  today: string; tomorrow: string;
  rangeEnd: string;   // סוף "עתידיות" ('9999' = הכל)
  from: string; to: string; rangeBad: boolean;
  rangeFetch: boolean; archFetch: boolean;
};

export function orderTabs<T extends Row>(i: TabsInput<T>): Record<OrderTab, T[]> {
  const { orders, fetched, today, tomorrow, rangeEnd, from, to, rangeBad, rangeFetch, archFetch } = i;
  const open = orders.filter((o) => !CLOSED.includes(o.status));
  const merge = (a: T[], b: T[]) => { const m = new Map(a.map((o) => [o.id, o])); b.forEach((o) => m.set(o.id, o)); return [...m.values()]; };
  const inRange = (o: T) => o.date >= from && o.date <= to;
  return {
    today: open.filter((o) => o.date === today).sort(urgentFirst),
    tomorrow: open.filter((o) => o.date === tomorrow).sort(urgentFirst),
    future: open.filter((o) => o.date > today && o.date <= rangeEnd).sort(byTime),
    overdue: open.filter((o) => o.date < today).sort(byTime),
    // כל ההזמנות בטווח – פתוחות, סגורות ומבוטלות
    range: rangeBad ? [] : (rangeFetch ? merge(fetched, orders.filter(inRange)) : orders.filter(inRange)).sort(byTime),
    archive: merge(archFetch ? fetched : [], orders).filter((o) => CLOSED.includes(o.status)).sort((a, b) => byTime(b, a)),
  };
}
