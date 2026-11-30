/* שם האשכול של הזמנה – לפי השיוך הנוכחי של הסניף, ולא לפי מה שנשמר בהזמנה (החלטה 30.11: חלוקה חדשה לאשכולות,
   וגם הזמנות עבר עוברות לחלוקה החדשה). השדה `cluster` בהזמנה ממשיך להישמר (תמונת מצב), ומשמש רק כגיבוי:
   הזמנה בלי סניף, או סניף שלא נמצא. הטבלה נקבעת מה-store ברינדור (setClusterMap), כמו רשימת הערוצים.
   בלי טבלה (בדיקות, לפני הטעינה) – בדיוק כמו קודם. שם האשכול בכל מקום רק דרך clusterLabel(o). */
import type { Order } from './types';

type Named = { id: string; name: string };
type BranchLink = { id: string; clusterId: string };

/* branchId → שם האשכול הנוכחי (גם סניף או אשכול לא פעילים) */
export type ClusterMap = ReadonlyMap<string, string>;
const EMPTY: ClusterMap = new Map();
let current: ClusterMap = EMPTY;
export const setClusterMap = (m: ClusterMap) => { current = m; };

export function buildClusterMap(branches: BranchLink[], clusters: Named[]): ClusterMap {
  const names = new Map(clusters.map((c) => [c.id, c.name.trim()]));
  const m = new Map<string, string>();
  branches.forEach((b) => { const n = names.get(b.clusterId); if (n) m.set(b.id, n); });
  return m;
}

export function clusterLabel(o: Pick<Order, 'branchId' | 'cluster'>, map: ClusterMap = current): string {
  // בלי התאמה – בדיוק הערך שנשמר (גם undefined בהזמנה ישנה מאוד), כדי שדוחות וייצוא לא ישתנו
  return (o.branchId && map.get(o.branchId)) || o.cluster;
}
