/* רשימת הפריטים החיה (שלב 12) – ליד הבוחר בהזמנה ובהצעת מחיר: כל השורות מכל הקטגוריות, מקובצות לפי קטגוריה.
   בכל שורה: שם, תוספות / חלוקה, מקור המחיר, כמות ומחיר שנערכים במקום (בלי לאבד את זיהוי המנה), סכום,
   ופעולות גלויות: ערוך (טוען לבוחר) · שכפל · מחק. שורה שלא נבחרה מהתפריט (ישנה / "אחר") – נערכת כאן בשורה עצמה.
   מחיר 0: "חסר מחיר", או "ללא חיוב" שנבחר במפורש (free). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Pencil, Trash2, X } from 'lucide-react';
import { OTHER, itemCategories } from '../../data/types';
import { Ltr, fmtMoney, parseMoney as money } from '../../lib/format';
import { SOURCE_LABEL } from './pricing';
import { QtyStepper } from './QtyStepper';
import './PickedList.css';

/* מקור המחיר מוצג רק כשהוא לא הרגיל: מחיר המשפחה / המחירון – בלי תג (זה המצב הצפוי בכל שורה) */
const QUIET = new Set<string>(['family', 'list']);

export type PickedRow = {
  key: string; group: string; name: string; detail?: string; qty: number; unitPrice: number; free?: boolean;
  source?: keyof typeof SOURCE_LABEL; // בלי – בלי תג
  fromMenu: boolean;      // נבחרה מהתפריט – "ערוך" טוען אותה לבוחר
  oldGroup?: string;      // שורה ישנה ב"אחר" – הקבוצה שנרשמה בה
  tops?: string;          // תוספות לעריכה בשורה (שורה שלא מהתפריט); undefined = בלי שדה תוספות
  problem?: string;       // שורה לא שלמה – מסומנת באדום
  need?: string;          // חסר שלא חוסם (למשל "חסרות תוספות" בפיצה מהצעה) – צהוב, ו"השלם" פותח לעריכה
};

export function PickedList({ rows, onQty, onPrice, onFree, onEdit, onDup, onRemove, onInline, editingKey, reveal = 0, empty, foot, title = 'פריטים בהזמנה' }: {
  rows: PickedRow[];
  onQty: (key: string, qty: number) => void;
  onPrice: (key: string, unit: number) => void;
  onFree: (key: string, free: boolean) => void;
  onEdit: (key: string) => void;
  onDup: (key: string) => void;
  onRemove: (key: string) => void;
  onInline: (key: string, patch: { name: string; tops?: string }) => void;
  editingKey?: string | null; reveal?: number; empty?: ReactNode; foot?: ReactNode; title?: string;
}) {
  const [priceText, setPriceText] = useState<Record<string, string>>({});
  const [inline, setInline] = useState<{ key: string; name: string; tops?: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // "הצג" / שמירה שנחסמה: הסמן לשורה הבעייתית הראשונה
  useEffect(() => {
    if (!reveal) return;
    const el = root.current?.querySelector<HTMLElement>('[data-bad] input, [data-missing] input');
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [reveal]);

  const order = [...itemCategories(), OTHER];
  const groups = order.map((g) => ({ g, rows: rows.filter((r) => (order.includes(r.group) ? r.group : OTHER) === g) })).filter((x) => x.rows.length);
  const units = rows.reduce((t, r) => t + r.qty, 0);
  const total = rows.reduce((t, r) => t + r.qty * r.unitPrice, 0);

  const saveInline = () => { if (inline && inline.name.trim()) { onInline(inline.key, { name: inline.name.trim(), tops: inline.tops }); setInline(null); } };

  return (
    <div className="pkl" ref={root} role="region" aria-label={title}>
      <div className="pkl__head">
        <h3 className="pkl__title">{title}</h3>
        {rows.length > 0 && <span className="pkl__count"><Ltr>{units}</Ltr> יח׳ · <Ltr>{rows.length}</Ltr> שורות</span>}
      </div>
      {!rows.length ? <p className="pkl__empty">{empty ?? 'עוד לא נוספו פריטים'}</p> : groups.map(({ g, rows: gr }) => (
        <section key={g} className="pkl__group" aria-label={g}>
          <p className="pkl__cat">{g} <span className="muted">· <Ltr>{gr.reduce((t, r) => t + r.qty, 0)}</Ltr></span></p>
          <ul className="pkl__list">
            {gr.map((r) => {
              const label = r.name || 'שורה';
              const editing = editingKey === r.key;
              const pt = priceText[r.key];
              if (inline?.key === r.key) return (
                <li key={r.key} className="pkl__row is-inline">
                  <span className="pkl__inline">
                    <input className="input input--sm" autoFocus value={inline.name} aria-label={`שם – ${label}`} onChange={(e) => setInline({ ...inline, name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveInline(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setInline(null); } }} />
                    {inline.tops !== undefined && <input className="input input--sm" value={inline.tops} placeholder="תוספות" aria-label={`תוספות – ${label}`} onChange={(e) => setInline({ ...inline, tops: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveInline(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setInline(null); } }} />}
                  </span>
                  <span className="pkl__acts">
                    <button type="button" className="icon-btn icon-btn--sm icon-btn--ok" aria-label={`שמור – ${label}`} onClick={saveInline}><Check size={16} /></button>
                    <button type="button" className="icon-btn icon-btn--sm" aria-label="ביטול" onClick={() => setInline(null)}><X size={16} /></button>
                  </span>
                </li>
              );
              return (
                <li key={r.key} className={`pkl__row ${editing ? 'is-editing' : ''} ${r.problem ? 'is-bad' : ''}`} data-bad={r.problem ? true : undefined} data-missing={r.source === 'missing' || !!r.need || undefined}>
                  <span className="pkl__name">
                    {r.oldGroup && <span className="pkl__old">{r.oldGroup}</span>}
                    <b>{r.name || <span className="pkl__noname">בלי שם</span>}</b>
                    {r.detail && <span className="pkl__detail">{r.detail}</span>}
                    {r.source && !QUIET.has(r.source) && <span className={`pkl__src pkl__src--${r.source}`}>
                      {SOURCE_LABEL[r.source]}
                      {r.source === 'missing' && <> · <button type="button" className="link" onClick={() => onFree(r.key, true)}>ללא חיוב</button></>}
                      {r.source === 'free' && <> · <button type="button" className="link" onClick={() => onFree(r.key, false)}>בטל</button></>}
                    </span>}
                    {r.need && <span className="pkl__need">{r.need} · <button type="button" className="link" onClick={() => onEdit(r.key)}>השלם</button></span>}
                    {r.problem && <span className="pkl__err">{r.problem}</span>}
                  </span>
                  <QtyStepper compact min={1} value={r.qty ? String(r.qty) : ''} label={`כמות – ${label}`} inputClassName={`pkl__qty ${r.problem && r.qty <= 0 ? 'is-invalid' : ''}`}
                    onChange={(v) => onQty(r.key, Number(v) || 0)} />
                  <span className="pkl__x" aria-hidden="true">×</span>
                  <input className={`input input--sm input--ltr pkl__price ${r.source === 'missing' ? 'is-miss' : ''}`} inputMode="decimal" placeholder={r.free ? '0' : '—'} aria-label={`מחיר ליחידה – ${label}`}
                    value={pt ?? (r.unitPrice ? String(r.unitPrice) : '')}
                    onChange={(e) => { setPriceText((m) => ({ ...m, [r.key]: e.target.value })); onPrice(r.key, money(e.target.value)); }}
                    onBlur={() => setPriceText((m) => { const n = { ...m }; delete n[r.key]; return n; })} />
                  <span className="pkl__sum">{r.free ? 'ללא חיוב' : r.qty && r.unitPrice ? <Ltr>{fmtMoney(r.qty * r.unitPrice)}</Ltr> : <span className="muted">—</span>}</span>
                  <span className="pkl__acts">
                    <button type="button" className="icon-btn icon-btn--sm pkl__edit" aria-label={`ערוך – ${label}`} aria-pressed={editing || undefined}
                      onClick={() => (r.fromMenu ? onEdit(r.key) : setInline({ key: r.key, name: r.name, tops: r.tops }))}><Pencil size={16} /></button>
                    <button type="button" className="icon-btn icon-btn--sm pkl__dup" aria-label={`שכפל – ${label}`} onClick={() => onDup(r.key)}><Copy size={16} /></button>
                    <button type="button" className="icon-btn icon-btn--sm pkl__del" aria-label={`מחק – ${label}`} onClick={() => onRemove(r.key)}><Trash2 size={16} /></button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="pkl__foot">
        {rows.length > 0 && <span className="pkl__total">סה״כ פריטים <b><Ltr>{fmtMoney(total)}</Ltr></b></span>}
        {foot}
      </div>
    </div>
  );
}
