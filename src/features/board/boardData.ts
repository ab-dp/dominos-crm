/* חישובי הבורד – פונקציות טהורות, בלי תצוגה. סכומים לפי תאריך אספקה ובלי ביטולים (אלא אם נאמר אחרת).
   הכנסות, "סופקו בזמן" והתקופות – מ-data/metrics.ts, כמו בדוחות, כדי שהבורד והדוח יציגו אותו מספר. */
import { clusterLabel } from '../../data/clusterLabel';
import type { OrderView } from '../../data/store';
import { WAITING, isExpired, type Quote } from '../../data/quotes';
import { CLOSED, PIZZA, categoryOf } from '../../data/types';
import { channelLabel } from '../../data/channels';
import { missingOf } from '../../rules-engine/health';
import { addDays, roundMoney, toISODate } from '../../lib/format';
import { PRESET_LABEL, isDelivered, lateKind, onTime, pctOf, presetRange, revenue, revenueOf } from '../../data/metrics';
import { FIRST_REAL_MONTH, addMonths, monthTotal, ymOf, type MonthTotal, type TotalsInput } from '../../data/monthTotals';

export type Period = 'week' | 'month' | 'prevMonth' | 'd30' | 'custom';
export const PERIOD_LABEL: Record<Period, string> = { week: PRESET_LABEL.week, month: PRESET_LABEL.month, prevMonth: PRESET_LABEL.prevMonth, d30: PRESET_LABEL.d30, custom: PRESET_LABEL.custom };

export type Range = { from: string; to: string };
const iso = toISODate;
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
const dayDiff = (a: string, b: string) => Math.round((new Date(b + 'T12:00').getTime() - new Date(a + 'T12:00').getTime()) / 86400000);
const daysIn = (r: Range) => dayDiff(r.from, r.to) + 1;

/* התקופה, והתקופה להשוואה – אותו אורך ממש לפני (בחודש הנוכחי: אותם ימים בחודש הקודם) */
export function periodRanges(p: Period, now: Date, custom: Range): { cur: Range; prev: Range; prevName: string } {
  if (p === 'month') {
    const from = monthStart(now);
    const prevFrom = monthStart(addDays(from, -1));
    const sameDay = Math.min(now.getDate(), monthEnd(prevFrom).getDate());
    return { cur: presetRange('month', now), prev: { from: iso(prevFrom), to: iso(new Date(prevFrom.getFullYear(), prevFrom.getMonth(), sameDay)) }, prevName: 'אותם ימים בחודש שעבר' };
  }
  if (p === 'prevMonth') {
    const from = monthStart(addDays(monthStart(now), -1));
    const prevFrom = monthStart(addDays(from, -1));
    return { cur: presetRange('prevMonth', now), prev: { from: iso(prevFrom), to: iso(monthEnd(prevFrom)) }, prevName: 'החודש שלפניו' };
  }
  if (p === 'week') {
    const from = addDays(now, -now.getDay()); // ראשון
    return { cur: presetRange('week', now), prev: { from: iso(addDays(from, -7)), to: iso(addDays(now, -7)) }, prevName: 'אותם ימים בשבוע שעבר' };
  }
  const cur = p === 'd30' ? presetRange('d30', now) : custom;
  const n = daysIn(cur);
  const prevTo = addDays(new Date(cur.from + 'T12:00'), -1);
  return { cur, prev: { from: iso(addDays(prevTo, -(n - 1))), to: iso(prevTo) }, prevName: `${n} הימים שלפני` };
}

export type Filters = { cluster: string; branch: string; handler: string; method: string };
export const NO_FILTERS: Filters = { cluster: '', branch: '', handler: '', method: '' };
export const applyFilters = (orders: OrderView[], f: Filters) => orders.filter((o) =>
  (!f.cluster || clusterLabel(o) === f.cluster) && (!f.branch || o.branchName === f.branch) && (!f.handler || o.handler === f.handler) && (!f.method || o.method === f.method));

const inRange = (o: { date: string }, r: Range) => o.date >= r.from && o.date <= r.to;
const live = (o: OrderView) => o.status !== 'cancelled';
/* הכנסות: סכום Q, ואם לא הוקלד – הסכום לחיוב (כמו בדוחות). הרשימות כאן כבר בלי ביטולים */
const sumOf = (list: OrderView[]) => revenue(list);
export const pizzasOf = (o: OrderView) => o.items.filter((i) => categoryOf(i) === PIZZA).reduce((t, i) => t + i.qty, 0);
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
/* שינוי באחוזים; null כשאין בסיס להשוואה */
export const delta = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

/* ---------- הזמנות קרובות: 7 הימים הקרובים, ומה מעבר ----------
   (עד נובמבר 2026 היה גם פילוח "מוכנות" – אישור לקוח ועדכון בתפעול. שני השלבים בוטלו) */
export type Day = { date: string; count: number; sum: number; pizzas: number; weekend: boolean };
export function horizon(orders: OrderView[], now: Date, days = 7) {
  const today = iso(now);
  const open = orders.filter((o) => live(o) && !CLOSED.includes(o.status) && o.date >= today);
  const list: Day[] = Array.from({ length: days }, (_, i) => {
    const d = addDays(now, i);
    const date = iso(d);
    const os = open.filter((o) => o.date === date);
    return { date, weekend: d.getDay() === 5 || d.getDay() === 6, count: os.length, sum: sumOf(os), pizzas: os.reduce((t, o) => t + pizzasOf(o), 0) };
  });
  const last = list[list.length - 1].date;
  const later = open.filter((o) => o.date > last);
  const week = open.filter((o) => o.date <= last);
  return {
    days: list,
    later: { count: later.length, sum: sumOf(later) },
    week: { count: week.length, sum: sumOf(week), pizzas: list.reduce((t, d) => t + d.pizzas, 0) },
  };
}

/* ---------- מכירות ---------- */
export type Sales = { count: number; sum: number; avg: number; pizzas: number; customers: number };
export function sales(orders: OrderView[], r: Range): Sales {
  const list = orders.filter((o) => inRange(o, r) && live(o));
  const sum = sumOf(list);
  return { count: list.length, sum, avg: list.length ? Math.round(sum / list.length) : 0, pizzas: list.reduce((t, o) => t + pizzasOf(o), 0), customers: new Set(list.map((o) => o.customerId)).size };
}
/* לפי יום – התקופה, ולצידה היום המקביל בתקופה הקודמת */
export type DayPoint = { date: string; count: number; sum: number; prevCount: number; prevSum: number };
export function byDay(orders: OrderView[], cur: Range, prev: Range): DayPoint[] {
  const out: DayPoint[] = [];
  for (let i = 0, d = new Date(cur.from + 'T12:00'); iso(d) <= cur.to; i += 1, d = addDays(d, 1)) out.push({ date: iso(d), count: 0, sum: 0, prevCount: 0, prevSum: 0 });
  const curIdx = new Map(out.map((p, i) => [p.date, i]));
  orders.forEach((o) => {
    if (!live(o)) return;
    const i = curIdx.get(o.date);
    if (i !== undefined) { out[i].count += 1; out[i].sum = roundMoney(out[i].sum + revenueOf(o)); return; }
    if (inRange(o, prev)) {
      const j = dayDiff(prev.from, o.date);
      if (j >= 0 && j < out.length) { out[j].prevCount += 1; out[j].prevSum = roundMoney(out[j].prevSum + revenueOf(o)); }
    }
  });
  return out;
}

/* ---------- עמידה בזמנים: אותה הגדרה כמו בדוחות (data/metrics.ts) – "בזמן" = סופקה (מלא או חלקי) בלי איחור.
   onTime + late = delivered; partial הוא "מתוכן חלקית" ולא קטגוריה נפרדת ---------- */
/* late = כל האיחורים; lateMinor / lateMajor / lateUnknown – הפיצול (עד X דק' / מעל X דק' / בלי דקות) */
export type Service = { onTime: number; late: number; lateMinor: number; lateMajor: number; lateUnknown: number; partial: number; cancelled: number; delivered: number; closed: number; onTimePct: number | null; overdue: number; lateBranches: { name: string; late: number; major: number; delivered: number }[] };
export function service(orders: OrderView[], r: Range, now: Date): Service {
  const list = orders.filter((o) => inRange(o, r));
  const done = list.filter(isDelivered);
  const t = onTime(list);
  const cancelled = list.filter((o) => o.status === 'cancelled').length;
  const by = new Map<string, { name: string; late: number; major: number; delivered: number }>();
  done.forEach((o) => { const k = o.branchName || '—'; const e = by.get(k) ?? { name: k, late: 0, major: 0, delivered: 0 }; e.delivered += 1; if (o.late) e.late += 1; if (lateKind(o) === 'major') e.major += 1; by.set(k, e); });
  return {
    onTime: t.onTime, late: t.late, lateMinor: t.lateMinor, lateMajor: t.lateMajor, lateUnknown: t.lateUnknown, partial: t.partial, cancelled, delivered: t.delivered, closed: t.delivered + cancelled,
    onTimePct: pctOf(t.rate),
    overdue: list.filter((o) => !CLOSED.includes(o.status) && o.date < iso(now)).length,
    // קודם האיחורים הארוכים (מעל X דק'), ואז כל האיחורים
    lateBranches: [...by.values()].filter((b) => b.late > 0).sort((a, b) => b.major - a.major || b.late - a.late || b.late / b.delivered - a.late / a.delivered).slice(0, 3),
  };
}

/* ---------- גבייה ובקרת קופה (מצב נוכחי, לא תלוי בתקופה) ---------- */
export type Aging = { label: string; count: number; sum: number };
export function collections(orders: OrderView[], now: Date) {
  const today = iso(now);
  const open = orders.filter((o) => o.method === 'account' && o.payment === 'pending' && live(o) && o.date <= today);
  const bucket = (min: number, max: number) => open.filter((o) => { const d = dayDiff(o.date, today); return d >= min && d <= max; });
  const aging: Aging[] = [
    { label: 'עד 30 יום', ...pack(bucket(0, 30)) },
    { label: '31–60 יום', ...pack(bucket(31, 60)) },
    { label: 'מעל 60 יום', ...pack(bucket(61, 100000)) },
  ];
  const gaps = orders.filter((o) => o.issues.some((i) => i.rule === 2));
  return {
    open: pack(open), aging,
    gaps: { count: gaps.length, sum: roundMoney(gaps.reduce((t, o) => t + Math.abs((o.qAmount ?? o.amount) - o.amount), 0)) },
    failed: pack(orders.filter((o) => o.payment === 'failed' && live(o))),
  };
}
function pack(list: OrderView[]) { return { count: list.length, sum: sumOf(list) }; }

/* ---------- דירוגים ---------- */
export type Ranked = { name: string; count: number; sum: number; share: number; onTimePct: number | null; missing: number };
function rank(list: OrderView[], key: (o: OrderView) => string): Ranked[] {
  const total = sumOf(list);
  const m = new Map<string, { name: string; count: number; sum: number; done: number; late: number; missing: number }>();
  list.forEach((o) => {
    const k = key(o) || '—';
    const e = m.get(k) ?? { name: k, count: 0, sum: 0, done: 0, late: 0, missing: 0 };
    e.count += 1; e.sum = roundMoney(e.sum + revenueOf(o));
    if (isDelivered(o)) { e.done += 1; if (o.late) e.late += 1; }
    if (missingOf(o).length) e.missing += 1;
    m.set(k, e);
  });
  return [...m.values()].sort((a, b) => b.sum - a.sum || b.count - a.count)
    .map((e) => ({ name: e.name, count: e.count, sum: e.sum, missing: e.missing, share: total ? Math.round((e.sum / total) * 100) : 0, onTimePct: pctOf(e.done ? (e.done - e.late) / e.done : null) }));
}
/* לפי ערוץ: הדירוג הרגיל, ועוד פיצות וממוצע להזמנה. הזמנות עם טקסט ישן – תחת "לא מסווג" (channelLabel), כך שהסך תואם לשאר הבורד */
export type ChannelRanked = Ranked & { pizzas: number; avg: number };
function rankChannels(list: OrderView[]): ChannelRanked[] {
  const pz = new Map<string, number>();
  list.forEach((o) => { const k = channelLabel(o) || '—'; pz.set(k, (pz.get(k) ?? 0) + pizzasOf(o)); });
  return rank(list, (o) => channelLabel(o)).map((r) => ({ ...r, pizzas: pz.get(r.name) ?? 0, avg: r.count ? Math.round(r.sum / r.count) : 0 }));
}
export function rankings(orders: OrderView[], r: Range) {
  const list = orders.filter((o) => inRange(o, r) && live(o));
  return { customers: rank(list, (o) => o.customerName), clusters: rank(list, (o) => clusterLabel(o)), branches: rank(list, (o) => o.branchName), team: rank(list, (o) => o.handler), channels: rankChannels(list) };
}

/* ---------- הצעות מחיר ---------- */
export function quotesSummary(quotes: Quote[], r: Range, now: Date, followups: number) {
  const today = iso(now);
  const soon = iso(addDays(now, 3));
  const open = quotes.filter((q) => (WAITING.includes(q.status) || q.status === 'approved') && !isExpired(q, today));
  const sent = quotes.filter((q) => q.issueDate >= r.from && q.issueDate <= r.to && q.status !== 'draft');
  const ordered = sent.filter((q) => q.status === 'ordered').length;
  return {
    open: open.length, openSum: roundMoney(open.reduce((t, q) => t + q.total, 0)),
    approved: open.filter((q) => q.status === 'approved').length,
    expiring: open.filter((q) => q.status !== 'approved' && q.validUntil && q.validUntil >= today && q.validUntil <= soon).length,
    followups,
    sent: sent.length, ordered, conversion: pct(ordered, sent.length),
  };
}

/* יעד: כמה אחוז הושג. הצפי לסוף החודש – monthForecast (הנוסחה הקודמת, סה"כ חלקי ימים שעברו, ספרה פעמיים הזמנות שנרשמו מראש) */
export const goalPace = (value: number, goal: number) => Math.round((value / goal) * 100);

/* ---------- צפי לסוף החודש (שלב 13ג) ----------
   ההזמנות נרשמות מראש, ולכן "סה"כ החודש חלקי ימים שעברו" סופר פעמיים את מה שכבר רשום לסוף החודש. במקום זה:
   מה שכבר היה (עד אתמול, בלי ביטולים) + לכל יום שנשאר (כולל היום) – הגבוה מבין מה שכבר רשום לאותו יום
   לבין הממוצע היומי של החודש עד עכשיו לסוג אותו יום (ראשון–חמישי / שישי–שבת). רק מהיום ה-5 בחודש; לפני כן – null. */
export const FORECAST_FROM_DAY = 5;
export function monthForecast(orders: Pick<OrderView, 'date' | 'status' | 'qAmount' | 'amount'>[], now: Date, valueOf: (o: Pick<OrderView, 'qAmount' | 'amount'>) => number = revenueOf): number | null {
  if (now.getDate() < FORECAST_FROM_DAY) return null;
  const today = iso(now);
  const first = iso(monthStart(now));
  const last = iso(monthEnd(now));
  const byDate = new Map<string, number>();
  orders.forEach((o) => { if (o.status !== 'cancelled' && o.date >= first && o.date <= last) byDate.set(o.date, (byDate.get(o.date) ?? 0) + valueOf(o)); });
  const weekend = (d: Date) => d.getDay() === 5 || d.getDay() === 6;
  const acc = { wk: { sum: 0, days: 0 }, we: { sum: 0, days: 0 } };
  let done = 0;
  for (let d = monthStart(now); iso(d) < today; d = addDays(d, 1)) {
    const v = byDate.get(iso(d)) ?? 0;
    done += v;
    const a = weekend(d) ? acc.we : acc.wk;
    a.sum += v; a.days += 1;
  }
  const all = (acc.wk.sum + acc.we.sum) / Math.max(1, acc.wk.days + acc.we.days);
  const avg = (d: Date) => { const a = weekend(d) ? acc.we : acc.wk; return a.days ? a.sum / a.days : all; };
  let rest = 0;
  for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); iso(d) <= last; d = addDays(d, 1)) rest += Math.max(byDate.get(iso(d)) ?? 0, avg(d));
  return Math.round(done + rest);
}

/* ---------- מגמה חודשית (שלב 13ג): 12 החודשים האחרונים, כל חודש מול אותו חודש שנה קודם ומול החודש שלפניו.
   כל סכום – מ-monthTotal (ידני עד אוקטובר 2026, אחר כך נתוני אמת), כך שאין שתי הגדרות. בחודש הנוכחי (חלקי):
   מול החודש הקודם – אותם ימים (מהרשימה החיה); מול שנה קודם – "עד כה" מתוך החודש המלא, בלי אחוז שינוי מטעה. ---------- */
export type MonthPoint = {
  ym: string; cur: MonthTotal | null; yearAgo: MonthTotal | null; monthAgo: MonthTotal | null;
  vsMonth: number | null;   // שינוי באחוזים מול החודש הקודם (בחודש חלקי – מול אותם ימים)
  vsYear: number | null;    // שינוי באחוזים מול אותו חודש שנה קודם (בחודש חלקי – null)
  ofYear: number | null;    // בחודש חלקי: כמה אחוז מהחודש המלא אשתקד כבר הושג
};
export function monthlySeries(t: TotalsInput, months = 12): MonthPoint[] {
  const cur = ymOf(t.now);
  const out: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const ym = addMonths(cur, -i);
    const c = monthTotal(ym, t);
    const y = monthTotal(addMonths(ym, -12), t);
    const m = monthTotal(addMonths(ym, -1), t);
    let vsMonth = c && m ? delta(c.sum, m.sum) : null;
    if (c?.partial && addMonths(ym, -1) < FIRST_REAL_MONTH) vsMonth = null; // החודש הקודם ידני – אין "אותם ימים"
    else if (c?.partial) {
      // אותם ימים בחודש הקודם – מהרשימה החיה (שמתחילה בתחילת החודש הקודם)
      const r = periodRanges('month', t.now, { from: '', to: '' });
      const live = t.live.filter((o) => o.status !== 'cancelled');
      const sum = (rg: Range) => revenue(live.filter((o) => o.date >= rg.from && o.date <= rg.to));
      vsMonth = delta(sum(r.cur), sum(r.prev));
    }
    out.push({
      ym, cur: c, yearAgo: y, monthAgo: m, vsMonth,
      vsYear: c && y && !c.partial ? delta(c.sum, y.sum) : null,
      ofYear: c?.partial && y && y.sum > 0 ? Math.round((c.sum / y.sum) * 100) : null,
    });
  }
  return out;
}

/* שינוי לכל שורה בדירוג מול התקופה הקודמת: name → הסכום בתקופה הקודמת (שורה שלא הייתה = 0 → "חדש") */
export const prevSums = (rows: Ranked[]) => new Map(rows.map((r) => [r.name, r.sum]));
