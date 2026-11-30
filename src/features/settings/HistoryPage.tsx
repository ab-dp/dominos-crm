/* נתוני עבר (מנהל בלבד): סך ההכנסות לכל חודש מינואר 2025 עד אוקטובר 2026, להשוואה לשנה שעברה בבורד ובדוחות.
   שורה לכל חודש, עמודה לכל שנה, ושינוי בין השנים. שדה ריק = לא הוזן (לא 0). נובמבר–דצמבר 2026 – מהמערכת, לקריאה בלבד.
   טיוטה ושמירה אחת, כמו במסך התפריט: אם מנהל אחר שמר בזמן העריכה – לא דורסים, וטוענים את הגרסה החדשה. נשמר ביומן. */
import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useStore } from '../../data/store';
import { saveMonthHistory, useLockedSums, useMonthHistory, type MonthHistory } from '../../data/monthHistory';
import { FIRST_REAL_MONTH, HISTORY_MONTHS, historyOutliers, monthTotal, parseHistoryInput } from '../../data/monthTotals';
import { REVENUE_HINT, revenue } from '../../data/metrics';
import { Button, Skeleton } from '../../design/components';
import { useToast } from '../../design/Toast';
import { Ltr, fmtMoney } from '../../lib/format';
import '../pages.css';
import './HistoryPage.css';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const YEARS = ['2025', '2026'];
const toText = (m: MonthHistory) => Object.fromEntries(HISTORY_MONTHS.map((k) => [k, m[k] === undefined ? '' : m[k].toLocaleString('en-US')]));
const sig = (m: MonthHistory) => JSON.stringify(HISTORY_MONTHS.map((k) => m[k] ?? null));

export function HistoryPage() {
  const { months, loading, error } = useMonthHistory();
  const locked = useLockedSums();
  const { orders, now } = useStore();
  const toast = useToast();
  const [text, setText] = useState<Record<string, string>>(() => toText(months));
  const [base, setBase] = useState(sig(months));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const parsed = useMemo(() => Object.fromEntries(HISTORY_MONTHS.map((k) => [k, parseHistoryInput(text[k] ?? '')])), [text]);
  const bad = HISTORY_MONTHS.filter((k) => parsed[k] === 'bad');
  const draft: MonthHistory = Object.fromEntries(HISTORY_MONTHS.flatMap((k) => (typeof parsed[k] === 'number' ? [[k, parsed[k] as number]] : [])));
  const dirty = bad.length > 0 || sig(draft) !== base;
  const serverSig = sig(months);
  const stale = dirty && serverSig !== base; // מנהל אחר שמר בזמן שערכתי
  const changed = HISTORY_MONTHS.filter((k) => parsed[k] === 'bad' || (parsed[k] ?? undefined) !== months[k]);
  // נטען / עודכן בשרת – מתעדכנים רק כשאין שינויים שלא נשמרו
  useEffect(() => { if (!dirty) { setText(toText(months)); setBase(serverSig); } }, [serverSig, dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const outliers = new Set(historyOutliers(draft));
  // הסכום לכל חודש: עד אוקטובר 2026 – מה שמוקלד עכשיו; אחר כך – מהמערכת
  const totalOf = (ym: string) => (ym < FIRST_REAL_MONTH ? (typeof parsed[ym] === 'number' ? { sum: parsed[ym] as number, partial: false } : null) : monthTotal(ym, { manual: {}, locked, live: orders, now }));
  // עזר: מה המערכת יודעת על חודש ישן (חודש שננעל, או החודש הקודם ברשימה החיה) – לא נכנס להשוואה
  const systemOf = (ym: string) => {
    if (locked[ym]) return locked[ym].sum;
    const own = orders.filter((o) => o.date.startsWith(ym));
    return own.length ? revenue(own) : null;
  };
  const yearSum = (y: string) => MONTHS.reduce((t, _, i) => t + (totalOf(`${y}-${String(i + 1).padStart(2, '0')}`)?.sum ?? 0), 0);

  const save = async () => {
    if (bad.length) document.getElementById(`hist-${bad[0]}`)?.focus();
    if (bad.length) return setErr(`יש ${bad.length === 1 ? 'שדה אחד' : `${bad.length} שדות`} עם מספר לא תקין – מספר בשקלים, או להשאיר ריק`);
    if (stale) return setErr('מנהל אחר שמר את נתוני העבר בזמן שערכת – טענו את הגרסה החדשה לפני שמירה');
    setBusy(true); setErr('');
    try { await saveMonthHistory(draft, months); setBase(sig(draft)); toast({ message: 'נתוני העבר נשמרו' }); }
    catch { setErr('השמירה נכשלה – רק מנהל מערכת יכול לשנות נתוני עבר'); }
    setBusy(false);
  };
  const reset = () => { setText(toText(months)); setBase(serverSig); setErr(''); };

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1 className="page__title">נתוני עבר</h1>
          <p className="page__sub" title={REVENUE_HINT}>הכנסות לכל חודש להשוואה לשנה שעברה – כמו בבורד, כולל מע"מ ודמי משלוח, בלי ביטולים. ריק = לא הוזן.</p>
        </div>
      </header>
      {error && <p className="cform__formerr" role="alert">{error} – רענן את הדף.</p>}
      {stale && !err && <p className="cform__formerr" role="status">מנהל אחר שמר את נתוני העבר בזמן שערכת</p>}
      <div className="card hist">
        {loading ? <div className="loading-rows" aria-busy="true" aria-label="טוען">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={36} />)}</div> : (
          <div className="hist__scroll">
            <table className="hist__table">
              <caption className="sr-only">הכנסות לפי חודש, 2025 ו-2026</caption>
              <thead>
                <tr>
                  <th scope="col">חודש</th>
                  {YEARS.map((y) => <th key={y} scope="col" className="num"><Ltr>{y}</Ltr><span className="hist__ysum"><Ltr>{fmtMoney(yearSum(y))}</Ltr></span></th>)}
                  <th scope="col" className="num">שינוי</th>
                </tr>
              </thead>
              <tbody>
                {MONTHS.map((name, i) => {
                  const mm = String(i + 1).padStart(2, '0');
                  const a = totalOf(`2025-${mm}`); const b = totalOf(`2026-${mm}`);
                  return (
                    <tr key={mm}>
                      <th scope="row">{name}</th>
                      {YEARS.map((y) => {
                        const ym = `${y}-${mm}`;
                        if (ym >= FIRST_REAL_MONTH) {
                          const t = totalOf(ym);
                          return <td key={y} className="num hist__sys">{t ? <><Ltr>{fmtMoney(t.sum)}</Ltr><span className="hist__note">{t.partial ? 'עד כה · מהמערכת' : 'מהמערכת'}</span></> : <span className="hist__note">מהמערכת</span>}</td>;
                        }
                        const sys = systemOf(ym);
                        const isBad = parsed[ym] === 'bad';
                        const id = `hist-${ym}`;
                        return (
                          <td key={y} className="num">
                            <label className="sr-only" htmlFor={id}>{name} {y}</label>
                            <input id={id} className={`input input--ltr hist__in ${changed.includes(ym) ? 'is-changed' : ''}`} inputMode="decimal" autoComplete="off" value={text[ym] ?? ''} placeholder="לא הוזן"
                              aria-invalid={isBad || undefined} aria-describedby={isBad || outliers.has(ym) || sys != null ? `${id}-n` : undefined}
                              onChange={(e) => { setErr(''); setText({ ...text, [ym]: e.target.value }); }}
                              onBlur={() => { const v = parseHistoryInput(text[ym] ?? ''); if (typeof v === 'number') setText((t) => ({ ...t, [ym]: v.toLocaleString('en-US') })); }} />
                            {isBad ? <span id={`${id}-n`} className="hist__note hist__note--bad">מספר לא תקין</span>
                              : outliers.has(ym) ? <span id={`${id}-n`} className="hist__note hist__note--warn">חריג – בדקו את המספר</span>
                              : sys != null ? <span id={`${id}-n`} className="hist__note">במערכת: <Ltr>{fmtMoney(sys)}</Ltr></span> : null}
                          </td>
                        );
                      })}
                      <td className="num hist__chg">{change(a, b)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="thr__foot hist__foot">
          {err ? <span className="cform__err" role="alert">{err}</span>
            : <span className="muted">{changed.length ? <>{changed.length === 1 ? 'שינוי אחד' : <><Ltr>{changed.length}</Ltr> שינויים</>} שלא נשמרו</> : 'רק מנהל מערכת יכול לשנות. כולם רואים את ההשוואות.'}</span>}
          {dirty && <Button variant="ghost" icon={<RotateCcw size={16} />} onClick={reset}>{stale ? 'טען את הגרסה החדשה' : 'בטל שינויים'}</Button>}
          <Button variant="primary" loading={busy} disabled={!dirty || loading} onClick={save}>שמור נתוני עבר</Button>
        </div>
      </div>
    </div>
  );
}

/* שינוי 2026 מול 2025: אחוז כששני החודשים מלאים; בחודש שעוד לא נגמר – "עד כה X%" מתוך החודש המלא אשתקד */
function change(a: { sum: number } | null, b: { sum: number; partial: boolean } | null) {
  if (!a || !b || a.sum <= 0) return <span className="hist__none">—</span>;
  if (b.partial) return <span className="hist__note">עד כה <Ltr>{Math.round((b.sum / a.sum) * 100)}%</Ltr></span>;
  const p = Math.round((b.sum / a.sum - 1) * 100);
  return <span className={p > 0 ? 'hist__up' : p < 0 ? 'hist__down' : ''}><Ltr>{p > 0 ? '▲' : p < 0 ? '▼' : ''} {Math.abs(p)}%</Ltr></span>;
}
