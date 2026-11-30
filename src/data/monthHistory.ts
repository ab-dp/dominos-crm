/* נתוני עבר (הגדרות ← נתוני עבר): סך ההכנסות לכל חודש מינואר 2025 עד אוקטובר 2026, להשוואה לשנה שעברה.
   מסמך אחד settings/monthHistory = { months: { 'YYYY-MM': ₪ }, updatedAt, updatedBy }. כולם קוראים, רק מנהל שומר
   (validMonthHistory בכללים). חודש שלא הוזן – אין לו מפתח (לא 0). כל שמירה נרשמת ביומן באותה פעולה. */
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { HISTORY_MAX, HISTORY_MONTHS } from './monthTotals';
import type { MonthDoc } from './months';

export type MonthHistory = Record<string, number>;

const clean = (m: Record<string, unknown>): MonthHistory =>
  Object.fromEntries(HISTORY_MONTHS.filter((k) => typeof m[k] === 'number' && Number.isFinite(m[k]) && (m[k] as number) >= 0 && (m[k] as number) < HISTORY_MAX).map((k) => [k, m[k] as number]));

export function useMonthHistory() {
  const [state, setState] = useState<{ months: MonthHistory; loading: boolean; error: string }>({ months: {}, loading: true, error: '' });
  useEffect(() => onSnapshot(doc(db, 'settings', 'monthHistory'),
    (s) => setState({ months: clean((s.data()?.months ?? {}) as Record<string, unknown>), loading: false, error: '' }),
    () => setState({ months: {}, loading: false, error: 'נתוני העבר לא נטענו' })), []);
  return state;
}

/* סיכומי החודשים הנעולים (סגירת חודש) – לעזר במסך נתוני העבר ולהשוואות */
export function useLockedSums() {
  const [sums, setSums] = useState<Record<string, { sum: number }>>({});
  useEffect(() => onSnapshot(query(collection(db, 'months'), where('status', '==', 'locked')),
    (s) => setSums(Object.fromEntries(s.docs.flatMap((d) => { const sum = (d.data() as MonthDoc).summary?.sum; return typeof sum === 'number' ? [[d.id, { sum }]] : []; }))),
    () => setSums({})), []);
  return sums;
}

export async function saveMonthHistory(next: MonthHistory, before: MonthHistory) {
  const u = auth.currentUser!;
  const months = clean(next);
  const changed = HISTORY_MONTHS.filter((k) => months[k] !== before[k]);
  const batch = writeBatch(db);
  batch.set(doc(db, 'settings', 'monthHistory'), { months, updatedAt: serverTimestamp(), updatedBy: u.uid });
  batch.set(doc(collection(db, 'auditLog')), {
    entity: 'settings', entityId: 'monthHistory', action: 'update', before, after: months, changed, source: 'form',
    by: u.uid, byName: u.displayName ?? u.email ?? '', at: serverTimestamp(), ok: true,
  });
  await batch.commit();
}
