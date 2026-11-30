/* אשכול לפי השיוך הנוכחי של הסניף (החלטה 30.11) – גם בהזמנות קיימות; בלי התאמה – הערך שנשמר בהזמנה */
import { afterEach, describe, expect, it } from 'vitest';
import { buildClusterMap, clusterLabel, setClusterMap } from '../src/data/clusterLabel';
import { groupByCluster } from '../src/data/opsSummary';
import { filterOptions, matchesFilters } from '../src/data/orderFilters';
import type { Order } from '../src/data/types';

const clusters = [{ id: 'c1', name: 'צפון חדש' }, { id: 'c2', name: ' דרום חדש ' }];
const branches = [{ id: 'b1', clusterId: 'c1' }, { id: 'b2', clusterId: 'c2' }, { id: 'b3', clusterId: 'gone' }];
const ord = (id: number, branchId: string, branchName: string, cluster: string) => ({ id, branchId, branchName, cluster, date: '2026-12-01', time: '12:00' }) as Order;
const list = [ord(1, 'b1', 'חיפה', 'צפון'), ord(2, 'b2', 'באר שבע', 'צפון'), ord(3, 'b3', 'אילת', 'דרום'), ord(4, '', '', 'מרכז')];

afterEach(() => setClusterMap(new Map()));

describe('clusterLabel', () => {
  it('בלי טבלה – הערך שנשמר בהזמנה', () => {
    expect(list.map((o) => clusterLabel(o))).toEqual(['צפון', 'צפון', 'דרום', 'מרכז']);
  });

  it('לפי השיוך הנוכחי; סניף בלי אשכול קיים או בלי סניף – הערך שנשמר', () => {
    setClusterMap(buildClusterMap(branches, clusters));
    expect(list.map((o) => clusterLabel(o))).toEqual(['צפון חדש', 'דרום חדש', 'דרום', 'מרכז']);
  });

  it('סיכום לתפעול וסינון לפי האשכול החדש', () => {
    setClusterMap(buildClusterMap(branches, clusters));
    expect(groupByCluster(list).map((g) => [g.name, g.orders.map((o) => o.id)])).toEqual([
      ['דרום', [3]], ['דרום חדש', [2]], ['מרכז', [4]], ['צפון חדש', [1]],
    ]);
    expect(list.filter((o) => matchesFilters(o, { cluster: 'דרום חדש' })).map((o) => o.id)).toEqual([2]);
    const branchOpts = filterOptions(list, ['branch'], { cluster: 'צפון חדש' })[0];
    expect(JSON.stringify(branchOpts)).toContain('חיפה');
    expect(JSON.stringify(branchOpts)).not.toContain('באר שבע');
  });
});
