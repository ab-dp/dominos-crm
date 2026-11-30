/* דוחות (אפיון 10): מרכז דוחות, ודף דוח אחיד – מסננים בשורה אחת, מדדים, גרף עם "הצג כטבלה",
   טבלה עם שורת סיכום, לחיצה על שורה מציגה את ההזמנות שמרכיבות אותה, וייצוא לאקסל שנרשם ביומן. */
import { useMemo, useState } from 'react';
import { StickyBar } from '../../design/StickyBar';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarCheck, ChartColumn, Download, RefreshCw, X, CalendarRange, ListOrdered, Users, Store, Radio, Wallet, UserCog } from 'lucide-react';
import { usePanel } from '../../app/PanelContext';
import { logReportExport, useOrdersRange } from '../../data/orders';
import { useStore } from '../../data/store';
import { METHOD_LABEL, OUTCOME_LABEL, type Order, type Outcome } from '../../data/types';
import { Button, EmptyState, Skeleton } from '../../design/components';
import { useToast } from '../../design/Toast';
import { Ltr, fmtDate, fmtMoney } from '../../lib/format';
import { PRESET_LABEL, presetRange, readPreset, type Preset } from '../../data/metrics';
import { REPORTS, qVal, type Col, type ReportDef, type ReportResult, type Row } from './defs';
import { BarChart } from './BarChart';
import { reportName, reportSheet } from './reportExcel';
import { downloadXlsx } from '../../lib/xlsx';
import { useProgressive } from '../../lib/useProgressive';
import { FilterBar } from '../../design/FilterBar';
import { FILTER_DEFS, filterOptions, matchesFilters, type FilterValues } from '../../data/orderFilters';
import '../pages.css';
import './ReportsPage.css';

/* ---------- מרכז הדוחות ---------- */
/* אייקון לכל דוח – שקט, באותו צבע, כדי שהרשימה לא תיראה כטקסט אחד ארוך */
const REPORT_ICON: Record<string, JSX.Element> = {
  period: <CalendarRange size={16} />, summary: <ListOrdered size={16} />, customers: <Users size={16} />, branches: <Store size={16} />,
  channels: <Radio size={16} />, credit: <Wallet size={16} />, team: <UserCog size={16} />,
};
export function ReportsHub() {
  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1 className="page__title">דוחות</h1>
          <p className="page__sub">לפי תאריך אספקה וסכום Q, בלי הזמנות שבוטלו.</p>
        </div>
      </header>
      <Link to="/reports/close" className="rhub__card rhub__card--feature">
        <span className="rhub__icon" aria-hidden="true"><CalendarCheck size={20} /></span>
        <span className="rhub__text"><b>סגירת חודש</b><span>השלמת חוסרים · בדיקת הקפות · העברה להנהלת חשבונות · נעילה עם סיכומים קפואים</span></span>
      </Link>
      <div className="rhub">
        {REPORTS.map((r) => (
          <Link key={r.id} to={r.link ?? `/reports/${r.id}`} className="rhub__card">
            <span className="rhub__icon" aria-hidden="true">{REPORT_ICON[r.id] ?? <ChartColumn size={16} />}</span>
            <span className="rhub__text"><b>{r.title}</b><span>{r.desc}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ---------- טווחי תאריכים: אותן תקופות ואותה משמעות כמו בסיכום תקופה ובבורד (data/metrics.ts) ---------- */
const PRESETS: Preset[] = ['week', 'month', 'prevMonth', 'd30', 'm3', 'custom'];

const fmtCell = (c: Col, v: string | number | undefined) => {
  if (v === undefined || v === '') return '';
  if (c.kind === 'money') return fmtMoney(Number(v));
  if (c.kind === 'pct') return `${v}%`;
  if (c.kind === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v);
  return String(v);
};

/* ---------- דף דוח ---------- */
export function ReportView() {
  const { id } = useParams();
  const def = REPORTS.find((r) => r.id === id);
  // דוח שהוסר (קישור ישן) – חוזרים למרכז הדוחות
  if (!def) return <Navigate to="/reports" replace />;
  if (!def || def.link) return <div className="page"><div className="card"><EmptyState icon={<ChartColumn size={20} />} title="הדוח לא נמצא" action={<Link className="btn btn--primary btn--md" to="/reports"><span className="btn__label">לכל הדוחות</span></Link>} /></div></div>;
  return <Report key={def.id} def={def} />;
}

function Report({ def }: { def: ReportDef }) {
  const { now, channels, clusterMap } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const preset = readPreset(params.get('range'), PRESETS);
  const { from: pf, to: pt } = presetRange(preset, now);
  const from = preset === 'custom' ? params.get('from') ?? pf : pf;
  const to = preset === 'custom' ? params.get('to') ?? pt : pt;
  const cluster = params.get('cluster') ?? '';
  const branch = params.get('branch') ?? '';
  const method = params.get('method') ?? '';
  const outcome = (params.get('outcome') ?? '') as Outcome | '';
  const handler = params.get('handler') ?? '';
  const channel = params.get('channel') ?? '';
  const fv: FilterValues = useMemo(() => ({ cluster, branch, channel, method, outcome, handler }), [cluster, branch, channel, method, outcome, handler]);
  const [cust, setCust] = useState('');
  const set = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v === null || v === '' ? p.delete(k) : p.set(k, v)));
    setParams(p, { replace: true });
  };

  const { orders: raw, loading, error, reload } = useOrdersRange(from, to);
  const dims = useMemo(() => filterOptions(raw, ['cluster', 'branch', 'channel', 'method', 'outcome', 'handler'], fv).map((d) => (d.key === 'cluster' ? { ...d, clears: ['branch'] } : d)), [raw, fv, channels, clusterMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const orders = useMemo(() => raw.filter((o) => matchesFilters(o, fv) && (!cust.trim() || o.customerName.includes(cust.trim()))), [raw, fv, cust, channels, clusterMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const res: ReportResult = useMemo(() => def.compute(orders), [def, orders, channels, clusterMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const prog = useProgressive(res.rows.length, res);
  const [picked, setPicked] = useState<Row | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const filtered = !!(cluster || branch || channel || cust.trim() || method || outcome || handler);
  const panel = usePanel();

  const [exporting, setExporting] = useState(false);
  const exportXlsx = async () => {
    setExporting(true);
    try {
      const filterText = filtered ? `מסונן: ${[cluster, branch, channel && FILTER_DEFS.channel.text(channel), cust.trim(), method && (METHOD_LABEL[method] ?? method), outcome && OUTCOME_LABEL[outcome], handler].filter(Boolean).join(' · ')}` : '';
      await downloadXlsx(`${reportName(def)} ${fmtDate(from)}-${fmtDate(to)}`, [reportSheet(def, res, `${fmtDate(from)} – ${fmtDate(to)}`, filterText)]);
      logReportExport(def.id, { from, to, rows: res.rows.length, filters: { cluster, branch, channel, customer: cust.trim(), method, outcome, handler } }).catch(() => undefined);
      toast({ message: <>הדוח יוצא לאקסל · <Ltr>{res.rows.length}</Ltr> שורות</> });
    } catch {
      toast({ tone: 'error', message: 'הייצוא נכשל – נסה שוב' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="page report">
      <button className="auth__back" onClick={() => nav('/reports')}><ArrowRight size={16} aria-hidden="true" /> דוחות</button>
      <header className="page__head">
        <div>
          <h1 className="page__title">{def.title}</h1>
          <p className="page__sub">{def.desc} · <Ltr>{fmtDate(from)}</Ltr> עד <Ltr>{fmtDate(to)}</Ltr></p>
        </div>
        <div className="page__head-end">
          <Button variant="ghost" size="sm" icon={<RefreshCw size={16} />} onClick={reload} disabled={loading}>רענן</Button>
          <Button variant="primary" icon={<Download size={16} />} onClick={exportXlsx} loading={exporting} disabled={loading || !res.rows.length}>ייצוא לאקסל</Button>
        </div>
      </header>

      {/* מסננים בשורה אחת */}
      <StickyBar>
      <div className="tablebar report__filters">
        <div className="seg" role="group" aria-label="טווח">
          {PRESETS.map((p) => [p, PRESET_LABEL[p]] as const).map(([p, l]) => <button key={p} className={preset === p ? 'is-on' : ''} aria-pressed={preset === p} onClick={() => set(p === 'custom' ? { range: p, from, to } : { range: p, from: null, to: null })}>{l}</button>)}
        </div>
        {preset === 'custom' && (
          <span className="report__dates">
            <input type="date" className="input input--sm" value={from} max={to} onChange={(e) => e.target.value && set({ from: e.target.value })} aria-label="מתאריך" />
            <span aria-hidden="true">–</span>
            <input type="date" className="input input--sm" value={to} min={from} onChange={(e) => e.target.value && set({ to: e.target.value })} aria-label="עד תאריך" />
          </span>
        )}
        <FilterBar dims={dims} values={fv} onChange={set} extraActive={cust.trim() ? 1 : 0} onClearAll={() => setCust('')}>
          <input className="input input--sm report__cust" value={cust} onChange={(e) => setCust(e.target.value)} placeholder="לקוח" aria-label="סינון לפי לקוח" />
        </FilterBar>
      </div>
      </StickyBar>

      {error && <p className="cform__formerr" role="alert">{error} – הדוח לא נטען.</p>}
      {loading ? (
        <div className="card loading-rows" aria-busy="true" aria-label="טוען דוח">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={28} />)}</div>
      ) : (
        <>
          {res.kpis && (
            <dl className="report__kpis">
              {res.kpis.map((k) => <div key={k.label} className={k.alert ? 'is-alert' : ''}><dt>{k.label}</dt><dd><Ltr>{k.money ? fmtMoney(Number(k.value)) : k.value}</Ltr>{k.sub && <small> {k.sub}</small>}</dd></div>)}
            </dl>
          )}

          {res.chart && res.rows.length > 0 && (
            <section className="card report__chart" aria-label={res.chart.title}>
              <div className="card__head">
                <h2 className="card__title">{res.chart.title}</h2>
                <div className="seg seg--sm-text" role="group" aria-label="תצוגה">
                  <button className={view === 'chart' ? 'is-on' : ''} aria-pressed={view === 'chart'} onClick={() => setView('chart')}>גרף</button>
                  <button className={view === 'table' ? 'is-on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}>הצג כטבלה</button>
                </div>
              </div>
              {view === 'chart' ? (
                <BarChart kind={res.chart.kind} money={res.chart.money}
                  data={res.rows.map((r) => ({ id: r.id, label: String(fmtCell({ key: '', label: '', kind: res.chart!.kind === 'time' && /^\d{4}-\d{2}-\d{2}$/.test(String(r.cells[res.chart!.labelKey])) ? 'date' : 'text' }, r.cells[res.chart!.labelKey])), value: Number(r.cells[res.chart!.valueKey]) || 0 }))}
                  onPick={(rid) => setPicked(res.rows.find((r) => r.id === rid) ?? null)} />
              ) : (
                <table className="report__mini">
                  <thead><tr><th>{res.cols.find((c) => c.key === res.chart!.labelKey)?.label}</th><th>{res.cols.find((c) => c.key === res.chart!.valueKey)?.label}</th></tr></thead>
                  <tbody>{res.rows.map((r) => <tr key={r.id}><td>{fmtCell(res.cols.find((c) => c.key === res.chart!.labelKey)!, r.cells[res.chart!.labelKey])}</td><td><Ltr>{res.chart!.money ? fmtMoney(Number(r.cells[res.chart!.valueKey])) : r.cells[res.chart!.valueKey]}</Ltr></td></tr>)}</tbody>
                </table>
              )}
            </section>
          )}

          <section className="card report__table-card" aria-labelledby="report-table-title">
            {res.rows.length > 0 && (
              <div className="card__head">
                <h2 id="report-table-title" className="card__title">{def.perOrder ? 'הזמנות' : 'פירוט'}</h2>
                <span className="report__count"><Ltr>{res.rows.length}</Ltr> {def.perOrder ? 'הזמנות' : 'שורות'}</span>
              </div>
            )}
            {res.note && res.rows.length > 0 && <p className="report__note">{res.note}</p>}
            {res.rows.length === 0 ? (
              <EmptyState icon={<ChartColumn size={20} />} title="אין נתונים בטווח הזה">נסה טווח תאריכים אחר או נקה את הסינון.</EmptyState>
            ) : (
              <div className="report__scroll">
                <table className="rtable">
                  <caption className="sr-only">{def.title}</caption>
                  <thead><tr>{res.cols.map((c) => <th key={c.key} className={c.kind === 'money' || c.kind === 'num' || c.kind === 'pct' ? 'num' : ''}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {res.rows.slice(0, prog.limit).map((r) => (
                      <tr key={r.id} className={picked?.id === r.id ? 'is-picked' : ''} tabIndex={0} onClick={(e) => (def.perOrder ? panel.open(r.orders[0].id, e.currentTarget) : setPicked(picked?.id === r.id ? null : r))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { if (def.perOrder) panel.open(r.orders[0].id, e.currentTarget); else setPicked(picked?.id === r.id ? null : r); } }} aria-label={def.perOrder ? `הזמנה ${r.id} – פתח את תיק ההזמנה` : `${r.cells[res.cols[0].key]} – הצג את ההזמנות`}>
                        {res.cols.map((c) => <td key={c.key} className={c.kind === 'money' || c.kind === 'num' || c.kind === 'pct' ? 'num' : c.key === 'items' ? 'rtable__wrap' : ''}>{c.kind && c.kind !== 'text' ? <Ltr>{fmtCell(c, r.cells[c.key])}</Ltr> : fmtCell(c, r.cells[c.key])}</td>)}
                      </tr>
                    ))}
                  </tbody>
                  {res.totals && (
                    <tfoot><tr>{res.cols.map((c) => <td key={c.key} className={c.kind === 'money' || c.kind === 'num' || c.kind === 'pct' ? 'num' : ''}>{c.kind && c.kind !== 'text' ? <Ltr>{fmtCell(c, res.totals![c.key])}</Ltr> : fmtCell(c, res.totals![c.key])}</td>)}</tr></tfoot>
                  )}
                </table>
              </div>
            )}
            {prog.hasMore && (
              <div ref={prog.moreRef} className="report__more">
                <button className="link" onClick={prog.showMore}>הצג עוד (<Ltr>{prog.rest}</Ltr> נוספות) · הסה"כ כולל את כל השורות</button>
              </div>
            )}
          </section>

          {picked && <DrillDown row={picked} title={String(picked.cells[res.cols[0].key])} onClose={() => setPicked(null)} />}
        </>
      )}
    </div>
  );
}

/* ההזמנות שמרכיבות שורה בדוח */
function DrillDown({ row, title, onClose }: { row: Row; title: string; onClose: () => void }) {
  const panel = usePanel();
  const list = [...row.orders].sort((a: Order, b: Order) => (a.date + a.time).localeCompare(b.date + b.time));
  return (
    <section className="card report__drill" aria-label={`ההזמנות של ${title}`}>
      <div className="card__head">
        <h2 className="card__title">ההזמנות: {title} <span className="muted"><Ltr>{list.length}</Ltr></span></h2>
        <button className="icon-btn icon-btn--sm" aria-label="סגור" onClick={onClose}><X size={16} /></button>
      </div>
      <ul className="report__orders">
        {list.map((o) => (
          <li key={o.id}>
            <button onClick={(e) => panel.open(o.id, e.currentTarget)}>
              <span className="report__oid"><Ltr>{o.id}</Ltr></span>
              <span className="report__odate"><Ltr>{fmtDate(o.date)}</Ltr> <Ltr>{o.time}</Ltr></span>
              <span className="report__ocust">{o.customerName} <span className="muted">· {o.branchName}</span></span>
              <span className="report__osum"><Ltr>{fmtMoney(qVal(o))}</Ltr>{o.status === 'cancelled' && <span className="muted"> · בוטלה</span>}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
