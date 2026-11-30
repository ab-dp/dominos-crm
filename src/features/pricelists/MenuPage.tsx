/* עורך התפריט (מנהל בלבד): עץ עם שלבים קבועים, ולידו תצוגה חיה של הבוחר כפי שהנציג יראה אותו.
   בלי מחירים – אלה במחירונים. משנים בטיוטה ושומרים פעם אחת.
   שלב 12: לכל סוג "הגדרות" – שם בשורה, שלבים משלו (או כמו הקטגוריה), סוגי תוספת זמינים והרכב קבוע; לכל וריאציה – שם בשורה.
   התצוגה החיה היא הבוחר עצמו (MenuPicker) על הטיוטה. */
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, ChevronUp, Lock, Pencil, Plus, RotateCcw, Save, Trash2, Wand2, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import {
  DEFAULT_MENU, STEP_LABEL, SYSTEM_CATEGORIES, fixedCategory, itemKinds, itemSteps, lineName, menuIssues, menuProblem, newMenuId, saveMenu, useMenu,
  type Menu, type MenuCategory, type MenuItem, type MenuOption, type MenuSteps,
} from '../../data/menu';
import { MenuPicker } from '../orders/MenuPicker';
import { Button, Skeleton } from '../../design/components';
import { useToast } from '../../design/Toast';
import '../pages.css';
import '../settings/ListsPage.css';
import './MenuPage.css';

const sig = (m: Menu) => JSON.stringify(m);

export function MenuPage() {
  const { isAdmin } = useAuth();
  const { menu, saved, loading, error } = useMenu();
  const toast = useToast();
  const [draft, setDraft] = useState<Menu>(menu);
  const [base, setBase] = useState(sig(menu));
  const [catId, setCatId] = useState(menu.categories[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const dirty = sig(draft) !== base;
  const serverSig = sig(menu);
  const stale = dirty && serverSig !== base; // מנהל אחר שמר בזמן שערכתי
  // נטען / עודכן בשרת – מתעדכנים רק כשאין שינויים שלא נשמרו (אחרת לא דורסים את העבודה)
  useEffect(() => { if (!dirty) { setDraft(menu); setBase(serverSig); } }, [serverSig, dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!draft.categories.some((c) => c.id === catId)) setCatId(draft.categories[0]?.id ?? ''); }, [draft, catId]);
  // יציאה מהדף עם שינויים שלא נשמרו – הדפדפן שואל
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  if (!isAdmin) return <Navigate to="/pricelists" replace />;
  const cat = draft.categories.find((c) => c.id === catId);
  const setCat = (patch: Partial<MenuCategory>) => setDraft((d) => ({ categories: d.categories.map((c) => (c.id === catId ? { ...c, ...patch } : c)) }));
  const problem = menuProblem(draft);

  const save = async () => {
    if (problem) { setErr(problem); return; }
    if (stale) { setErr('מנהל אחר שמר את התפריט בזמן שערכת – טענו את הגרסה החדשה לפני שמירה'); return; }
    setBusy(true); setErr('');
    try { await saveMenu(draft, menu); setBase(sig(draft)); toast({ message: 'התפריט נשמר' }); }
    catch { setErr('השמירה נכשלה – רק מנהל מערכת יכול לשנות את התפריט'); }
    setBusy(false);
  };

  return (
    <div className="page menu-ed">
      <Link className="auth__back" to="/pricelists"><ArrowRight size={16} aria-hidden="true" /> מחירונים</Link>
      <header className="page__head">
        <div>
          <h1 className="page__title">תפריט</h1>
          <p className="page__sub">קטגוריות, סוגים ושלבי בחירה</p>
        </div>
        <div className="page__head-end">
          {dirty && <Button variant="ghost" icon={<RotateCcw size={16} />} onClick={() => { setDraft(menu); setBase(serverSig); setErr(''); }}>{stale ? 'טען את הגרסה החדשה' : 'בטל שינויים'}</Button>}
          <Button variant="primary" icon={<Save size={16} />} loading={busy} disabled={!dirty && saved} onClick={save}>{dirty || !saved ? 'שמור תפריט' : 'נשמר'}</Button>
        </div>
      </header>
      {error && <p className="cform__formerr" role="alert">{error}</p>}
      {err && <p className="cform__formerr" role="alert">{err}</p>}
      {stale && !err && <p className="cform__formerr" role="status">מנהל אחר שמר את התפריט בזמן שערכת</p>}

      {!loading && <MenuCheck menu={draft} onFix={(m) => setDraft(m)} />}
      {loading ? <div className="card"><Skeleton h={200} /></div> : (
        <div className="menu-ed__grid">
          {/* עץ הקטגוריות */}
          <div className="card menu-ed__tree" role="region" aria-label="עץ התפריט">
            <OptionList
              title="קטגוריות" items={draft.categories} selected={catId} onSelect={setCatId} addLabel="קטגוריה חדשה"
              onChange={(cats) => setDraft({ categories: cats as MenuCategory[] })}
              make={(name) => ({ id: newMenuId(), name, active: true, steps: { variation: false, toppingKind: false, toppingText: false, split: false }, items: [], toppingKinds: [] })}
              meta={(c) => `${(c as MenuCategory).items.length} סוגים`}
            />
            <ul className="menu-ed__sys" aria-label="קטגוריות מערכת">
              {SYSTEM_CATEGORIES.map((s) => <li key={s.id}><Lock size={14} aria-hidden="true" /> {s.name}</li>)}
            </ul>
          </div>

          {/* הקטגוריה שנבחרה */}
          {cat ? (
            <section className="card menu-ed__cat" aria-labelledby="menu-cat-h">
              <h2 id="menu-cat-h" className="menu-ed__h">{cat.name || 'קטגוריה בלי שם'}{!cat.active && <span className="tag-inactive">לא פעילה</span>}</h2>
              <fieldset className="menu-ed__steps">
                <legend className="menu-ed__k">שלבי הבחירה</legend>
                {(Object.keys(STEP_LABEL) as (keyof MenuSteps)[]).map((k) => (
                  <label key={k} className="menu-ed__step">
                    <input type="checkbox" checked={cat.steps[k]} onChange={(e) => setCat({ steps: { ...cat.steps, [k]: e.target.checked } })} />
                    <span><b>{STEP_LABEL[k].title}</b></span>
                  </label>
                ))}
              </fieldset>
              <OptionList key={`items-${cat.id}`} title="סוגים" items={cat.items} addLabel="סוג חדש"
                onChange={(items) => setCat({ items: items as MenuItem[] })}
                make={(name) => ({ id: newMenuId(), name, active: true, variations: [] })}
                expandLabel="הגדרות"
                expand={(it, update) => <ItemSettings cat={cat} it={it as MenuItem} update={(next) => update(next)} />}
                meta={(it) => itemMeta(cat, it as MenuItem)}
              />
              {cat.steps.toppingKind && (
                <OptionList key={`tk-${cat.id}`} title="סוגי תוספת" items={cat.toppingKinds} addLabel="סוג תוספת"
                  onChange={(tk) => setCat({ toppingKinds: tk })} make={(name) => ({ id: newMenuId(), name, active: true })}
                  meta={(k) => (k.choices?.some((x) => x.trim()) ? `${k.choices.filter((x) => x.trim()).length} לבחירה · חובה` : '')}
                  expandLabel="רשימת בחירה"
                  expand={(k, update) => k.id === 'without' ? <p className="muted">ב"ללא תוספת" אין מה לבחור</p> : (
                    <label className="menu-ed__tops">
                      <span className="menu-ed__k">לבחירה ב"{k.name}" <span className="muted">(שורה לכל אפשרות; ריק = בלי רשימה)</span></span>
                      <textarea className="input cform__ta" rows={5} value={(k.choices ?? []).join('\n')} aria-label={`רשימת בחירה – ${k.name}`}
                        onChange={(e) => update({ ...k, choices: e.target.value.split('\n').map((x) => x.trimStart()) })} />
                    </label>
                  )}
                  extra={(k, update) => k.id === 'without' || k.choices?.some((x) => x.trim()) ? null : (
                    <label className="menu-ed__flag">
                      <input type="checkbox" checked={!!k.composed} onChange={(e) => update({ ...k, composed: e.target.checked || undefined })} />
                      הרכב קבוע (בלי טקסט תוספות)
                    </label>
                  )} />
              )}
              {cat.steps.toppingText && (
                <label className="menu-ed__tops">
                  <span className="menu-ed__k">רשימת תוספות לבחירה מהירה <span className="muted">(רשות – שורה לכל תוספת; ריק = רק הקלדה)</span></span>
                  <textarea className="input cform__ta" rows={4} value={(cat.toppings ?? []).join('\n')}
                    onChange={(e) => setCat({ toppings: e.target.value.split('\n').map((x) => x.replace(/,/g, ' ').trimStart()) })} placeholder={'פטריות\nזיתים\nבצל'} />
                </label>
              )}
            </section>
          ) : <section className="card menu-ed__cat"><p className="muted">אין קטגוריות. הוסיפו קטגוריה ברשימה.</p></section>}

          {/* תצוגה חיה – הבוחר עצמו, על הטיוטה */}
          <aside className="card menu-ed__preview" aria-label="תצוגה חיה של הבוחר">
            <p className="menu-ed__k">תצוגה חיה</p>
            <MenuPicker menu={draft} catalog={[]} onAdd={() => false} other active={cat ? fixedCategory(cat) : undefined}
              onCategory={(n) => { const c = draft.categories.find((x) => fixedCategory(x) === n); if (c && c.id !== catId) setCatId(c.id); }} />
          </aside>
        </div>
      )}
      {!loading && !saved && <p className="menu-ed__foot"><button type="button" className="link" onClick={() => setDraft(DEFAULT_MENU)}>חזרה לברירת המחדל</button></p>}
    </div>
  );
}

/* רשימה עם שינוי שם, השבתה, הזזה בחצים והוספה – אותה התנהגות בקטגוריות, סוגים, וריאציות וסוגי תוספת */
function OptionList<T extends MenuOption>({ title, items, onChange, make, addLabel, selected, onSelect, meta, expand, expandLabel = 'וריאציות', compact, labels, extra }: {
  title: string; items: T[]; onChange: (next: T[]) => void; make: (name: string) => T; addLabel: string;
  selected?: string; onSelect?: (id: string) => void; meta?: (it: T) => string;
  expand?: (it: T, update: (next: T) => void) => React.ReactNode; expandLabel?: string; compact?: boolean;
  labels?: (it: T) => string; // "שם בשורה" לכל אפשרות (וריאציות): מה שיופיע בשורה כשהשדה ריק
  extra?: (it: T, update: (next: T) => void) => React.ReactNode; // תוכן נוסף בשורה (למשל "הרכב קבוע" בסוג תוספת)
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const update = (id: string, patch: Partial<T>) => onChange(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const move = (i: number, dir: -1 | 1) => { const j = i + dir; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const add = () => { const v = adding.trim(); if (!v) return; const it = make(v); onChange([...items, it]); setAdding(''); onSelect?.(it.id); };
  return (
    <div className={`menu-ed__list ${compact ? 'is-compact' : ''}`}>
      <p className="menu-ed__k">{title}</p>
      <ul className="litems">
        {items.map((it, i) => (
          <li key={it.id} className={`litem ${it.active ? '' : 'is-inactive'} ${selected === it.id ? 'is-selected' : ''}`}>
            {editing === it.id ? (
              <span className="litem__edit">
                <input className="input input--sm" autoFocus value={name} maxLength={40} aria-label={`שם חדש ל${it.name}`}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (name.trim()) update(it.id, { name: name.trim() } as Partial<T>); setEditing(null); } }} />
                <button className="icon-btn icon-btn--sm icon-btn--ok" aria-label="שמור שם" onClick={() => { if (name.trim()) update(it.id, { name: name.trim() } as Partial<T>); setEditing(null); }}><Check size={16} /></button>
                <button className="icon-btn icon-btn--sm" aria-label="ביטול" onClick={() => setEditing(null)}><X size={16} /></button>
              </span>
            ) : (
              <>
                {onSelect
                  ? <button type="button" className="litem__label menu-ed__pick" aria-current={selected === it.id ? 'true' : undefined} onClick={() => onSelect(it.id)}>{it.name}</button>
                  : <span className="litem__label">{it.name}</span>}
                {meta?.(it) && <span className="muted menu-ed__meta">{meta(it)}</span>}
                {!it.active && <span className="tag-inactive">לא פעיל</span>}
                <span className="litem__actions">
                  {expand && <button type="button" className="link menu-ed__exp" aria-expanded={open === it.id} aria-label={`${expandLabel} – ${it.name}`} onClick={() => setOpen(open === it.id ? null : it.id)}>{expandLabel}</button>}
                  <button className="icon-btn icon-btn--sm" aria-label={`הזז למעלה: ${it.name}`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={14} /></button>
                  <button className="icon-btn icon-btn--sm" aria-label={`הזז למטה: ${it.name}`} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ChevronDown size={14} /></button>
                  <button className="icon-btn icon-btn--sm" aria-label={`שנה שם: ${it.name}`} onClick={() => { setEditing(it.id); setName(it.name); }}><Pencil size={14} /></button>
                  <button className="litem__toggle" aria-label={`${it.active ? 'השבת' : 'הפעל'}: ${it.name}`} onClick={() => update(it.id, { active: !it.active } as Partial<T>)}>{it.active ? 'השבת' : 'הפעל'}</button>
                  {/* מחיקה – רק למה שהושבת קודם. בהזמנות ובהצעות השם שמור כטקסט, אז הן לא משתנות; נשמר רק ב"שמור תפריט" */}
                  {!it.active && <button className="icon-btn icon-btn--sm" aria-label={`מחק: ${it.name}`} onClick={() => onChange(items.filter((x) => x.id !== it.id))}><Trash2 size={14} /></button>}
                </span>
              </>
            )}
            {labels && editing !== it.id && (
              <label className="menu-ed__label">
                <span>שם בשורה</span>
                <input className="input input--sm" value={it.label ?? ''} maxLength={60} placeholder={labels(it)} aria-label={`שם בשורה – ${it.name}`}
                  onChange={(e) => update(it.id, { label: e.target.value } as Partial<T>)} />
              </label>
            )}
            {extra && editing !== it.id && extra(it, (next) => onChange(items.map((x) => (x.id === it.id ? next : x))))}
            {expand && open === it.id && <div className="menu-ed__sub">{expand(it, (next) => onChange(items.map((x) => (x.id === it.id ? next : x))))}</div>}
          </li>
        ))}
        {items.length === 0 && <li className="litem muted">עוד אין</li>}
      </ul>
      <form className="ladd" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input input--sm" value={adding} maxLength={40} onChange={(e) => setAdding(e.target.value)} placeholder={addLabel} aria-label={addLabel} />
        <Button size="sm" type="submit" icon={<Plus size={16} />} disabled={!adding.trim()}>הוסף</Button>
      </form>
    </div>
  );
}

/* תקציר ליד הסוג: וריאציות, הרכב קבוע, שלבים מותאמים */
function itemMeta(cat: MenuCategory, it: MenuItem) {
  const st = itemSteps(cat, it);
  return [st.variation && it.variations.length ? `${it.variations.length} וריאציות${it.varOptional ? ' + רגיל' : ''}` : '', it.fixed ? 'הרכב קבוע' : it.steps ? 'שלבים משלו' : '', it.kinds?.length ? `${it.kinds.length} סוגי תוספת` : ''].filter(Boolean).join(' · ');
}

/* הגדרות סוג (שלב 12): שם בשורה, שלבים (כמו הקטגוריה / משלו), סוגי תוספת זמינים, הרכב קבוע, וריאציות */
function ItemSettings({ cat, it, update }: { cat: MenuCategory; it: MenuItem; update: (next: MenuItem) => void }) {
  const st = itemSteps(cat, it);
  const own = !!it.steps;
  const set = (patch: Partial<MenuItem>) => update({ ...it, ...patch });
  const kindsOn = cat.toppingKinds.filter((k) => k.active);
  return (
    <div className="menu-item">
      <label className="menu-ed__label">
        <span>שם בשורה</span>
        <input className="input input--sm" value={it.label ?? ''} maxLength={60} placeholder={it.name} aria-label={`שם בשורה – ${it.name}`} onChange={(e) => set({ label: e.target.value })} />
      </label>
      <fieldset className="menu-item__steps">
        <legend className="menu-ed__k">שלבי הבחירה לסוג הזה</legend>
        <div className="seg" role="radiogroup" aria-label={`שלבים – ${it.name}`}>
          <button type="button" role="radio" aria-checked={!own} className={!own ? 'is-on' : ''} onClick={() => set({ steps: undefined })}>כמו הקטגוריה</button>
          <button type="button" role="radio" aria-checked={own} className={own ? 'is-on' : ''} onClick={() => set({ steps: { ...cat.steps } })}>משלו</button>
        </div>
        {own && (Object.keys(STEP_LABEL) as (keyof MenuSteps)[]).map((k) => (
          <label key={k} className="menu-ed__step">
            <input type="checkbox" checked={!!(it.steps?.[k] ?? cat.steps[k])} disabled={!!it.fixed && k !== 'variation'} onChange={(e) => set({ steps: { ...cat.steps, ...it.steps, [k]: e.target.checked } })} />
            <span><b>{STEP_LABEL[k].title}</b></span>
          </label>
        ))}
      </fieldset>
      {(cat.steps.toppingKind || it.steps?.toppingKind) && !it.fixed && kindsOn.length > 0 && (
        <fieldset className="menu-item__kinds">
          <legend className="menu-ed__k">סוגי תוספת זמינים <span className="muted">(בלי סימון – כולם)</span></legend>
          {kindsOn.map((k) => (
            <label key={k.id} className="menu-item__kind">
              <input type="checkbox" checked={!!it.kinds?.includes(k.id)}
                onChange={(e) => { const next = e.target.checked ? [...(it.kinds ?? []), k.id] : (it.kinds ?? []).filter((x) => x !== k.id); set({ kinds: next.length ? next : undefined }); }} />
              {k.name}
            </label>
          ))}
        </fieldset>
      )}
      <label className="menu-ed__label">
        <span>הרכב קבוע</span>
        <input className="input input--sm" value={it.fixed ?? ''} maxLength={80} placeholder="למשל: פפרוני, סלמי, נקניקיות" aria-label={`הרכב קבוע – ${it.name}`} onChange={(e) => set({ fixed: e.target.value || undefined })} />
      </label>
      {it.fixed?.trim() && <p className="muted menu-item__hint">בהרכב קבוע הבוחר מדלג על סוג תוספת, תוספות וחלוקה</p>}
      {st.variation && it.variations.some((v) => v.active) && (
        <label className="menu-ed__flag">
          <input type="checkbox" checked={!!it.varOptional} onChange={(e) => set({ varOptional: e.target.checked || undefined })} />
          אפשר גם בלי וריאציה ("רגיל" – {it.name})
        </label>
      )}
      {st.variation && (
        <OptionList compact title={`וריאציות של ${it.name}`} items={it.variations} addLabel="וריאציה"
          onChange={(vs) => set({ variations: vs })} make={(name) => ({ id: newMenuId(), name, active: true })}
          labels={(v) => lineName(it, v)}
          extra={(v, upd) => { const avail = itemKinds(cat, it); if (avail.length < 2) return null; return (
            <fieldset className="menu-item__kinds menu-item__kinds--var">
              <legend className="menu-ed__k">סוגי תוספת ל{lineName(it, v)} <span className="muted">(בלי סימון – כמו {it.name})</span></legend>
              {avail.map((k) => (
                <label key={k.id} className="menu-item__kind">
                  <input type="checkbox" checked={!!v.kinds?.includes(k.id)}
                    onChange={(e) => { const next = e.target.checked ? [...(v.kinds ?? []), k.id] : (v.kinds ?? []).filter((x) => x !== k.id); upd({ ...v, kinds: next.length ? next : undefined }); }} />
                  {k.name}
                </label>
              ))}
            </fieldset>
          ); }} />
      )}
    </div>
  );
}

/* בדיקת התפריט: מה יקשה על הנציג בבוחר, ותיקון בלחיצה. התיקונים על הטיוטה – נשמרים רק ב"שמור תפריט" */
function MenuCheck({ menu, onFix }: { menu: Menu; onFix: (m: Menu) => void }) {
  const issues = menuIssues(menu);
  const fixable = issues.filter((x) => x.fix);
  if (!issues.length) return <p className="menu-check menu-check--ok" role="status"><Check size={16} aria-hidden="true" /> בדיקת התפריט: לא נמצא מה לתקן</p>;
  return (
    <section className="card menu-check" aria-labelledby="menu-check-h">
      <div className="menu-check__head">
        <h2 id="menu-check-h" className="menu-ed__k"><Wand2 size={16} aria-hidden="true" /> בדיקת התפריט · {issues.length}</h2>
        {fixable.length > 1 && <Button size="sm" onClick={() => onFix(fixable.reduce((m, x) => x.apply(m), menu))}>תקן הכל ({fixable.length})</Button>}
      </div>
      <ul className="menu-check__list">
        {issues.map((x) => (
          <li key={x.key}>
            <span>{x.text}</span>
            {x.fix ? <button type="button" className="link" onClick={() => onFix(x.apply(menu))}>{x.fix}</button> : <span className="muted">לשנות שם באחד מהם</span>}
          </li>
        ))}
      </ul>
      <p className="muted menu-check__foot">התיקונים נכנסים לטיוטה – בודקים בתצוגה החיה ושומרים ב"שמור תפריט"</p>
    </section>
  );
}
