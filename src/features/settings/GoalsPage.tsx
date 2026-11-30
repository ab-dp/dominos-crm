/* יעדים (מנהל בלבד): יעד חודשי להזמנות, להכנסות ולאספקה בזמן. שדה ריק = אין יעד, והבורד לא מציג השוואה. נשמר ביומן. */
import { useEffect, useState } from 'react';
import { GOAL_META, saveGoals, useGoals, type Goals } from '../../data/goals';
import { Button } from '../../design/components';
import { useToast } from '../../design/Toast';
import { cleanAmount } from '../../lib/format';
import '../pages.css';
import './ThresholdsPage.css';

const KEYS: (keyof Goals)[] = ['orders', 'revenue', 'onTimePct'];
/* חתימה של היעדים – 0 / חסר = אין יעד */
const sig = (g: Goals) => JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, g[k] && g[k]! > 0 ? g[k] : 0])));
const toText = (g: Goals) => Object.fromEntries(KEYS.map((k) => [k, g[k] ? String(g[k]) : ''])) as Record<keyof Goals, string>;

export function GoalsPage() {
  const goals = useGoals();
  const toast = useToast();
  const [draft, setDraft] = useState(() => toText(goals));
  const [base, setBase] = useState(() => sig(goals));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const parse = (k: keyof Goals) => { const v = Number(cleanAmount(draft[k])); return draft[k].trim() ? v : 0; };
  const dirty = KEYS.some((k) => String(parse(k)) !== String(JSON.parse(base)[k] ?? 0));
  const serverSig = sig(goals);
  const stale = dirty && serverSig !== base; // מנהל אחר שמר בזמן שערכתי
  // נטען / עודכן בשרת – מתעדכנים רק כשאין שינויים שלא נשמרו (עד 30.11.2026 השמירה של מנהל אחר דרסה את מה שהוקלד)
  useEffect(() => { if (!dirty) { setDraft(toText(goals)); setBase(serverSig); } }, [serverSig, dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (stale) return setErr('מנהל אחר שמר יעדים בזמן שערכת – טענו את הגרסה החדשה לפני שמירה');
    for (const k of KEYS) {
      const v = parse(k);
      if (draft[k].trim() && (!Number.isFinite(v) || v <= 0 || v > GOAL_META[k].max)) return setErr(`${GOAL_META[k].title}: מספר בין 1 ל-${GOAL_META[k].max.toLocaleString('he-IL')}, או להשאיר ריק`);
    }
    setBusy(true);
    try { const next = Object.fromEntries(KEYS.map((k) => [k, parse(k)])) as Goals; await saveGoals(next, goals); setBase(sig(next)); toast({ message: 'היעדים נשמרו – הבורד משווה אליהם מעכשיו' }); }
    catch { toast({ tone: 'error', message: 'השמירה נכשלה – בדוק חיבור' }); }
    setBusy(false);
  };

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1 className="page__title">יעדים</h1>
          <p className="page__sub">יעד חודשי. שדה ריק – אין יעד, והבורד לא משווה אליו.</p>
        </div>
      </header>
      {stale && !err && <p className="cform__formerr" role="status">מנהל אחר שמר יעדים בזמן שערכת</p>}
      <div className="card thr">
        {KEYS.map((k) => {
          const m = GOAL_META[k];
          return (
            <label key={k} className="thr__row">
              <span className="thr__text"><b>{m.title}</b><span>{m.hint}</span></span>
              <span className="thr__input">
                <input className="input input--ltr" inputMode="decimal" value={draft[k]} placeholder="אין יעד"
                  onChange={(e) => { setErr(''); setDraft({ ...draft, [k]: e.target.value }); }} />
                <span className="thr__unit">{m.unit}</span>
              </span>
            </label>
          );
        })}
        <div className="thr__foot">
          {err ? <span className="cform__err" role="alert">{err}</span> : <span className="muted">רק מנהל מערכת יכול לשנות יעדים.</span>}
          {dirty && <Button variant="ghost" onClick={() => { setDraft(toText(goals)); setBase(serverSig); setErr(''); }}>{stale ? 'טען את הגרסה החדשה' : 'בטל שינויים'}</Button>}
          <Button variant="primary" loading={busy} disabled={!dirty} onClick={save}>שמור יעדים</Button>
        </div>
      </div>
    </div>
  );
}
