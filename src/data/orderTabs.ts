/* לשוניות מסך ההזמנות – פונקציה טהורה, כדי שאפשר יהיה לבדוק אותה (tests/orderTabs.test.ts).
   היום · מחר · עתידיות (כל מה שאחרי היום, כולל מחר) · פתוחות שעבר מועדן · לפי תאריכים (כל טווח, גם עתידי וגם ארכיון) · ארכיון. */
import { CLOSED, type Order } from './types';
import { HEALTH_RANK, type Health } from '../rules-engine/health';
import { isDelivered } from './metrics';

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

/* היום: הפתוחות ב-today, והסגורות של היום (סופקה, חלקית, בוטלה) ב-todayClosed – לפי שעה. בחצות הן עוברות לארכיון,
   כי "היום" נגזר מהשעון של המערכת. */
export function orderTabs<T extends Row>(i: TabsInput<T>): Record<OrderTab, T[]> & { todayClosed: T[] } {
  const { orders, fetched, today, tomorrow, rangeEnd, from, to, rangeBad, rangeFetch, archFetch } = i;
  const open = orders.filter((o) => !CLOSED.includes(o.status));
  const merge = (a: T[], b: T[]) => { const m = new Map(a.map((o) => [o.id, o])); b.forEach((o) => m.set(o.id, o)); return [...m.values()]; };
  const inRange = (o: T) => o.date >= from && o.date <= to;
  return {
    today: open.filter((o) => o.date === today).sort(urgentFirst),
    todayClosed: orders.filter((o) => o.date === today && CLOSED.includes(o.status)).sort(byTime),
    tomorrow: open.filter((o) => o.date === tomorrow).sort(urgentFirst),
    future: open.filter((o) => o.date > today && o.date <= rangeEnd).sort(byTime),
    overdue: open.filter((o) => o.date < today).sort(byTime),
    // כל ההזמנות בטווח – פתוחות, סגורות ומבוטלות
    range: rangeBad ? [] : (rangeFetch ? merge(fetched, orders.filter(inRange)) : orders.filter(inRange)).sort(byTime),
    // ארכיון: סגורות שתאריכן לא היום – מה שנסגר היום נשאר בלשונית "היום" עד חצות
    archive: merge(archFetch ? fetched : [], orders).filter((o) => CLOSED.includes(o.status) && o.date !== today).sort((a, b) => byTime(b, a)),
  };
}

/* "סופקו באיחור" – בדיוק "איחורים" בבורד ובדוחות (onTime().late), כולל סופקה חלקית באיחור */
export const lateDelivered = (o: Pick<Order, 'status' | 'late'>) => isDelivered(o) && !!o.late;

/* הסיכום בפס "נסגרו": כמה סופקו (כולל חלקית), מתוכן באיחור, וכמה בוטלו */
export function closedCounts(list: Pick<Order, 'status' | 'late'>[]) {
  return {
    delivered: list.filter(isDelivered).length,
    late: list.filter(lateDelivered).length,
    cancelled: list.filter((o) => o.status === 'cancelled').length,
  };
}
