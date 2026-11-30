/* הסיכום בפס "נסגרו" (מסך היום ולשונית "היום" בהזמנות): "סופקו 4 · באיחור 2 · בוטלו 1" – חלקים ריקים לא מוצגים */
import { Fragment } from 'react';
import { closedCounts } from '../../data/orderTabs';
import { Ltr } from '../../lib/format';
import type { Order } from '../../data/types';

export function ClosedSummary({ list }: { list: Pick<Order, 'status' | 'late'>[] }) {
  const c = closedCounts(list);
  const parts: [string, number][] = [['סופקו', c.delivered], ['באיחור', c.late], ['בוטלו', c.cancelled]];
  return <>{parts.filter(([, n]) => n > 0).map(([label, n], i) => <Fragment key={label}>{i > 0 && ' · '}{label} <Ltr>{n}</Ltr></Fragment>)}</>;
}
