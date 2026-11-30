/* מחירון בסיס (settings/pricing, החלטה 30.11): מחירון אחד שמנהל מסמן. הזמנה חדשה והצעה חדשה ללקוח בלי מחירון משלו
   יושבות עליו לבד; במסך המחירונים הוא ראשון ובולט. כולם קוראים, רק מנהל משנה (settings/{key} בכללים) – בלי כלל חדש.
   מחירון לא פעיל לא משמש כבסיס, גם אם סומן (נבדק ב-baseListId). מחירון שנמחק – כמו בלי בסיס. */
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { PriceList } from './priceLists';

let cached = '';
export function useBasePriceListId(): string {
  const [id, setId] = useState(cached);
  useEffect(() => onSnapshot(doc(db, 'settings', 'pricing'),
    (s) => { const v = s.data()?.basePriceListId; cached = typeof v === 'string' ? v : ''; setId(cached); },
    () => setId('')), []);
  return id;
}

/* הבסיס בפועל: רק אם המחירון קיים ופעיל */
export const baseListId = (lists: Pick<PriceList, 'id' | 'active'>[], id: string) => (id && lists.some((p) => p.id === id && p.active) ? id : '');

export async function setBasePriceList(id: string, before: string) {
  const u = auth.currentUser!;
  const batch = writeBatch(db);
  batch.set(doc(db, 'settings', 'pricing'), { basePriceListId: id, updatedAt: serverTimestamp(), updatedBy: u.uid }, { merge: true });
  batch.set(doc(collection(db, 'auditLog')), { entity: 'settings', entityId: 'pricing', action: 'update', before: { basePriceListId: before }, after: { basePriceListId: id }, source: 'form', by: u.uid, byName: u.displayName ?? u.email ?? '', at: serverTimestamp(), ok: true });
  await batch.commit();
}
