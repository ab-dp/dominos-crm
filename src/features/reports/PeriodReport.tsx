/* סיכום תקופה – דוח להנהלה: בוחרים תקופה, ושתי לשוניות – כל ההזמנות (שורה לכל הזמנה) וסיכום בטבלאות.
   הייצוא לאקסל בונה קובץ מעוצב משתי הלשוניות (periodExcel), ונרשם ביומן. */
import { useMemo, useState } from 'react';
import { StickyBar } from '../../design/StickyBar';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChartColumn, Download, RefreshCw } from 'lucide-react';
import { usePanel } from '../../app/PanelContext';
import { logReportExport, useOrdersRange } from '../../data/orders';
import { useStore } from '../../data/store';
import { Button, EmptyState, Skeleton } from '../../design/components';
import { useToast } from '../../design/Toast';
import { Ltr, fmtDate, fmtMoney, toISODate } from '../../lib/format';
import { PERIOD_PRESETS, calendarMonth, compare, compareRange, missingQ, ordersTable, summary, type Cell, type Kind, type STable } from './periodData';
import { useLockedSums, useMonthHistory } from '../../data/monthHistory';
import { addMonths, monthName, monthTotal, ymOf } from '../../data/monthTotals';
import { PRESET_LABEL, presetRange, readPreset } from '../../data/metrics';
import { useProgressive } from '../../lib/useProgressive';
import '../pages.css';
import './ReportsPage.css';
import './PeriodReport.css';

const NUMERIC: Kind[] = ['num', 'money', 'pct'];
function show(v: Cell, kind: Kind) {
  if (v === null || v === '') return '';
  if (typeof v === 'string') return kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? <Ltr>{fmtDate(v)}</Ltr> : kind === 'text' ? v : <Ltr>{v}</Ltr>;
  if (kind === 'money') return <Ltr>{fmtMoney(v)}</Ltr>;
  if (kind === 'pct') return <Ltr>{Math.round(v * 100)}%</Ltr>;
  return <Ltr>{kind === 'id' ? v : v.toLocaleString('en-US')}</Ltr>;
}

/* טבלה אחת – משמשת גם לרשימת ההזמנות וגם לטבלאות הסיכום */
function Table({ t, onRow }: { t: STable; onRow?: (i: number, el: HTMLElement) => void }) {
  const cls = (k: Kind) => (NUMERIC.includes(k) ? 'num' : '');
  const prog = useProgressive(t.rows.length, t);
  return (
    <>
    <div className="report__scroll">
      <table className={`rtable rtable--stack ${onRow ? '' : 'rtable--static'}`}>
        <caption className="sr-only">{t.title}</caption>
        <thead><tr>{t.cols.map((c) => <th key={c.label} className={cls(c.kind)}>{c.label}</th>)}</tr></thead>
        <tbody>
          {t.rows.slice(0, prog.limit).map((r, i) => (
            <tr key={t.ids?.[i] ?? i} className={r.includes('בוטלה') ? 'is-cancelled' : ''}
              {...(onRow ? { tabIndex: 0, onClick: (e) => onRow(i, e.currentTarget), onKeyDown: (e) => { if (e.key === 'Enter') onRow(i, e.currentTarget); }, 'aria-label': `הזמנה ${t.ids?.[i]} – פתח את תיק ההזמנה` } : {})}>
              {r.map((v, j) => { const k = t.cellKinds?.[i]?.[j] ?? t.cols[j].kind; return <td key={j} className={cls(k)} data-label={t.cols[j].label}>{show(v, typeof v === 'string' && k !== 'date' ? 'text' : k)}</td>; })}
            </tr>
          ))}
        </tbody>
        {t.total && <tfoot><tr>{t.total.map((v, j) => <td key={j} className={cls(t.cols[j].kind)} data-label={t.cols[j].label}>{show(v, j === 0 || typeof v === 'string' ? 'text' : t.cols[j].kind)}</td>)}</tr></tfoot>}
      </table>
    </div>
    {prog.hasMore && (
      <div ref={prog.moreRef} className="report__more">
        <button className="link" onClick={prog.showMore}>הצג עוד (<Ltr>{prog.rest}</Ltr> נוספות) · הסה"כ כולל את כל השורות</button>
      </div>
    )}
    </>
  );
}

export function PeriodReport() {
  const { now, channels, clusterMap, orders: liveOrders } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const panel = usePanel();
  const [params, setParams] = useSearchParams();
  const preset = readPreset(params.get('range'), PERIOD_PRESETS);
  const { from: pf, to: pt } = presetRange(preset, now);
  const from = preset === 'custom' ? params.get('from') ?? pf : pf;
  const to = preset === 'custom' ? params.get('to') ?? pt : pt;
  const tab = params.get('tab') === 'summary' ? 'summary' : 'orders';
  const set = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v === null || v === '' ? p.delete(k) : p.set(k, v)));
    setParams(p, { replace: true });
  };

  const { orders, loading, error, reload } = useOrdersRange(from, to);
  const ot = useMemo(() => ordersTable(orders), [orders, channels, clusterMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => summary(orders, from, to), [orders, from, to, clusterMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const noQ = useMemo(() => missingQ(orders).length, [orders]);
  /* השוואה (שלב 13ג): התקופה הקודמת נטענת רק בלשונית הסיכום; אשתקד – רק לחודש קלנדרי, ורק הכנסות (monthTotal) */
  const today = toISODate(now);
  const pr = compareRange(from, to, today);
  const prevQ = useOrdersRange(pr.from, pr.to, tab === 'summary');
  const history = useMonthHistory();
  const lockedSums = useLockedSums();
  const calYm = calendarMonth(from, to, today);
  const lyYm = calYm ? addMonths(calYm, -12) : null;
  const lyTotal = lyYm ? monthTotal(lyYm, { manual: history.months, locked: lockedSums, live: liveOrders, now }) : null;
  const cmp = useMemo(() => (prevQ.loading ? null : compare(orders, prevQ.orders, {
    prevLabel: pr.label, yearLabel: lyYm ? monthName(lyYm) : null, yearSum: lyTotal ? lyTotal.sum : null, partial: calYm === ymOf(now) && to < toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  })), [orders, prevQ.orders, prevQ.loading, pr.label, lyYm, lyTotal?.sum, calYm, now, to]); // eslint-disable-line react-hooks/exhaustive-deps
  // שורת משנה בכרטיס ההכנסות: מול אותו חודש אשתקד (רק בחודש שלם)
  const kpis = useMemo(() => sum.kpis.map((k) => {
    if (k.label !== 'הכנסות' || !cmp || !lyYm || !lyTotal || lyTotal.sum <= 0) return k;
    const row = cmp.rows[0];
    const v = row[5];
    return { ...k, sub: typeof v === 'number' ? `${v >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(v * 100))}% מול ${monthName(lyYm)}` : typeof v === 'string' ? `${v} מ${monthName(lyYm)}` : k.sub };
  }), [sum.kpis, cmp, lyYm, lyTotal]);
  const [busy, setBusy] = useState(false);

  const exportXlsx = async () => {
    setBusy(true);
    try {
      const { exportPeriodExcel } = await import('./periodExcel');
      await exportPeriodExcel({ from, to, orders: ot, summary: { kpis, tables: cmp ? [cmp, ...sum.tables] : sum.tables }, missingQ: noQ, fileName: `סיכום תקופה ${fmtDate(from)}-${fmtDate(to)}.xlsx` });
      logReportExport('period', { from, to, rows: ot.rows.length }).catch(() => undefined);
      toast({ message: <>הדוח יוצא לאקסל · <Ltr>{ot.rows.length}</Ltr> הזמנות</> });
    } catch {
      toast({ message: 'הייצוא נכשל – נסה שוב', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const notes = [ot.note, noQ ? `${noQ} הזמנות בלי סכום Q – בסה"כ נלקח במקומן הסכום לחיוב` : ''].filter(Boolean);

  return (
    <div className="page report">
      <button className="auth__back" onClick={() => nav('/reports')}><ArrowRight size={16} aria-hidden="true" /> דוחות</button>
      <header className="page__head">
        <div>
          <h1 className="page__title">סיכום תקופה</h1>
          <p className="page__sub">לפי תאריך אספקה וסכום Q · <Ltr>{fmtDate(from)}</Ltr> עד <Ltr>{fmtDate(to)}</Ltr></p>
        </div>
        <div className="page__head-end">
          <Button variant="ghost" size="sm" icon={<RefreshCw size={16} />} onClick={reload} disabled={loading}>רענן</Button>
          <Button variant="primary" icon={<Download size={16} />} onClick={exportXlsx} loading={busy} disabled={loading || !orders.length}>ייצוא לאקסל</Button>
        </div>
      </header>

      <StickyBar>
      <div className="tablebar report__filters">
        <div className="seg" role="group" aria-label="תקופה">
          {PERIOD_PRESETS.map((p) => [p, PRESET_LABEL[p]] as const).map(([p, l]) => <button key={p} className={preset === p ? 'is-on' : ''} aria-pressed={preset === p} onClick={() => set(p === 'custom' ? { range: p, from, to } : { range: p, from: null, to: null })}>{l}</button>)}
        </div>
        {preset === 'custom' && (
          <span className="report__dates">
            <input type="date" className="input input--sm" value={from} max={to} onChange={(e) => e.target.value && set({ from: e.target.value })} aria-label="מתאריך" />
            <span aria-hidden="true">–</span>
            <input type="date" className="input input--sm" value={to} min={from} onChange={(e) => e.target.value && set({ to: e.target.value })} aria-label="עד תאריך" />
          </span>
        )}
      </div>

      <nav className="tabs preport__tabs" role="tablist" aria-label="סיכום תקופה">
        <button role="tab" id="pt-orders" aria-controls="pp-orders" aria-selected={tab === 'orders'} className={`tab ${tab === 'orders' ? 'is-on' : ''}`} onClick={() => set({ tab: null })}>
          הזמנות {!loading && <span className="tab__count"><Ltr>{ot.rows.length}</Ltr></span>}
        </button>
        <button role="tab" id="pt-summary" aria-controls="pp-summary" aria-selected={tab === 'summary'} className={`tab ${tab === 'summary' ? 'is-on' : ''}`} onClick={() => set({ tab: 'summary' })}>סיכום</button>
      </nav>
      </StickyBar>

      {error && <p className="cform__formerr" role="alert">{error} – הדוח לא נטען.</p>}
      {loading ? (
        <div className="card loading-rows" aria-busy="true" aria-label="טוען דוח">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={28} />)}</div>
      ) : !orders.length ? (
        <section className="card"><EmptyState icon={<ChartColumn size={20} />} title="אין הזמנות בתקופה הזו">בחר תקופה אחרת.</EmptyState></section>
      ) : tab === 'orders' ? (
        <section className="card report__table-card" role="tabpanel" id="pp-orders" aria-labelledby="pt-orders">
          {notes.length > 0 && <p className="preport__note">{notes.join(' · ')}</p>}
          <Table t={ot} onRow={(i, el) => panel.open(ot.ids![i], el)} />
        </section>
      ) : (
        <div className="preport__sum" role="tabpanel" id="pp-summary" aria-labelledby="pt-summary">
          <dl className="report__kpis">
            {kpis.map((k) => <div key={k.label}><dt>{k.label}</dt><dd>{show(k.value, k.kind)}{k.sub && <small> {k.sub}</small>}</dd></div>)}
          </dl>
          {prevQ.error && <p className="cform__formerr" role="alert">{prevQ.error} – ההשוואה לתקופה הקודמת לא נטענה.</p>}
          {!cmp && !prevQ.error && <section className="card preport__block" aria-busy="true" aria-label="טוען השוואה"><Skeleton h={120} /></section>}
          {(cmp ? [cmp, ...sum.tables] : sum.tables).map((t) => (
            <section key={t.id} className="card preport__block" aria-labelledby={`ps-${t.id}`}>
              <div className="card__head">
                <h2 id={`ps-${t.id}`} className="card__title">{t.title}</h2>
              </div>
              {t.note && <p className="preport__note">{t.note}</p>}
              {t.rows.length > 0 && <Table t={t} />}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
