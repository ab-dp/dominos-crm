/* הבוחר המדורג (שלב 7ג, מאחורי מתג): קטגוריה ← סוג ← וריאציה ← סוג תוספת ← תוספות ← חלוקה ← כמות ומחיר ← "הוסף".
   הכל מהתפריט (settings/menu); שלב שכבוי בתפריט לא מופיע. המחיר – מהמחירון (pricing.ts), ואפשר לשנות ידנית.
   מקלדת: חצים בתוך שלב, Enter בוחר ומתקדם לשלב הבא. בלי מקשי קיצור ובלי הצעות מהיסטוריה.
   שלב 7ד – אותו בוחר בשלושה מקומות (mode):
   order – הזמנה (הכל). quote – הצעת מחיר: בלי טקסט תוספות וחלוקה; סוג התוספת נכנס לשם ("משפחתית ללא").
   list – מחירון: רק סוג ווריאציה, בלי כמות ומחיר; הקטגוריה נקבעת מבחוץ (category) לפי הלשונית של המחירון.
   שלב 12:
   - השלבים וסוגי התוספת לפי הסוג (itemSteps / itemKinds), הרכב קבוע מדלג על הבחירות, והשם בשורה לפי "שם בשורה" (lineName).
   - החלפת סוג שומרת בחירות שעדיין תקפות ומנקה את השאר; לפני ההוספה – שורת "ייכנס".
   - חיפוש מנה בכל הקטגוריות; משפחה עם כמה גרסאות (בלי תוספות) – כמות ליד כל גרסה ו"הוסף 10 כריכים" אחד.
   - עריכה ושכפול: load טוען שורה קיימת עם כל הבחירות; בעריכה הכפתור "עדכן שורה" (onUpdate).
   - אחרי הוספה נשארים באותה משפחה, והכמות חוזרת ל-1. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { newId } from '../../data/customers';
import { fixedCategory, itemKinds, itemSteps, kindChoices, kindTakesText, lineName, searchMenu, useMenu, type Menu, type MenuCategory, type MenuHit, type MenuItem, type MenuOption } from '../../data/menu';
import { OTHER, partsText, splitPart } from '../../data/types';
import { Button } from '../../design/components';
import { Ltr, fmtMoney, parseMoney as money } from '../../lib/format';
import type { CatalogItem, Line } from './ItemsBuilder';
import { SOURCE_LABEL, menuRef, pickedToppings, priceFor, quoteName } from './pricing';
import './MenuPicker.css';

export { fixedCategory } from '../../data/menu';
export { pickedToppings, priceFor, quoteName } from './pricing';

type Split = 1 | 2 | 4;
const SPLIT: [Split, string][] = [[1, 'שלם'], [2, 'חצי'], [4, 'רבע']];
const NO_PARTS = ['', '', '', ''];
/* "רגיל" – בסוג עם וריאציות שמסומן "אפשר גם בלי וריאציה" (varOptional) */
const BASE = '-';
const realVar = (v: string) => (v === BASE ? '' : v);
/* אחרי שהמסך התעדכן: React מעדכן מיד אחרי לחיצה / מקש, ולכן setTimeout מספיק – ובניגוד ל-requestAnimationFrame עובד גם בחלון שלא בחזית */
const later = (fn: () => void) => { setTimeout(fn, 0); };
const digits = (s: string) => Number(s.replace(/\D/g, '')) || 0;

export type PickerMode = 'order' | 'quote' | 'list';

/* משלוח בבוחר: סוגי המשלוח מהמחירון (לשונית "משלוח"). הבחירה קובעת את דמי המשלוח של ההזמנה / ההצעה – לא שורה, כדי שלא ייספר פעמיים */
export type FeeOption = { id: string; name: string; price?: number };
export type FeePick = { options: FeeOption[]; chosen?: string; amount: string; onPick: (o: FeeOption | null) => void; onAmount: (text: string) => void };
/* שורה שנטענת לבוחר: edit – "עדכן שורה" על אותה שורה; copy – שכפול לעריכה, "הוסף" יוצר שורה חדשה. n – מונה לטעינה חוזרת */
export type PickerLoad = { line: Line; as: 'edit' | 'copy'; n: number };

/* active – הקטגוריה שנבחרה מבחוץ (למשל קפיצה לשורה עם שגיאה); bad – קטגוריה עם שורה חסרה (מסומנת בלשונית).
   fee – לשונית "משלוח" (רק כשיש משלוח); other – לשונית "אחר": מוצר כללי בטקסט חופשי עם כמות ומחיר.
   menu – תפריט במקום התפריט השמור (התצוגה החיה בעורך התפריט) */
export function MenuPicker({ catalog, onAdd, onUpdate, load, onCancelLoad, onCategory, counts, mode = 'order', category, active, bad, only, fee, other = false, menu: menuProp }: {
  catalog: CatalogItem[]; onAdd: (l: Line) => void | false; onUpdate?: (key: string, l: Line) => void; load?: PickerLoad | null; onCancelLoad?: () => void;
  onCategory?: (name: string) => void; counts?: (name: string) => number;
  mode?: PickerMode; category?: string; active?: string; bad?: (name: string) => boolean; only?: string[]; fee?: FeePick; other?: boolean; menu?: Menu;
}) {
  const live = useMenu().menu;
  const menu = menuProp ?? live;
  const cats = menu.categories.filter((c) => c.active && (!only || only.includes(fixedCategory(c))));
  const byActive = () => (active ? cats.find((c) => fixedCategory(c) === active) : undefined);
  const [catId, setCatId] = useState(() => (byActive() ?? cats[0])?.id ?? '');
  const cat = category !== undefined ? cats.find((c) => fixedCategory(c) === category) : cats.find((c) => c.id === catId) ?? byActive() ?? cats[0];
  const isList = mode === 'list';
  const [extra, setExtra] = useState<'' | 'fee' | 'other'>(() => (other && active === OTHER ? 'other' : ''));
  const [oName, setOName] = useState('');
  const [itemId, setItemId] = useState('');
  const [varId, setVarId] = useState('');
  const [kindId, setKindId] = useState('');
  const [tops, setTops] = useState('');
  const [choice, setChoice] = useState(''); // בסוג תוספת עם רשימת בחירה (למשל איזה MIX)
  const [split, setSplit] = useState<Split>(1);
  const [parts, setParts] = useState<string[]>(NO_PARTS);
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState<string | null>(null); // null = מהמחירון
  const [bulk, setBulk] = useState<Record<string, string>>({});
  const [part, setPart] = useState(0); // החלק שבעריכה בחלוקה – לשם נכנסת תוספת מהרשימה
  const [editKey, setEditKey] = useState<string | null>(null);
  const loadedFree = useRef(false);
  const [q, setQ] = useState('');
  const [hitAt, setHitAt] = useState(0);
  const [err, setErr] = useState('');
  const [added, setAdded] = useState('');
  const root = useRef<HTMLDivElement>(null);

  const items = cat?.items.filter((i) => i.active) ?? [];
  const item = items.find((i) => i.id === itemId);
  const steps = cat ? itemSteps(cat, item) : undefined;
  const vars = steps?.variation ? item?.variations.filter((v) => v.active) ?? [] : [];
  const varOpt = !!item?.varOptional && vars.length > 0;
  const vid = realVar(varId);
  const kinds = !isList && cat && item ? itemKinds(cat, item, vid) : [];
  const kind = kinds.find((k) => k.id === kindId);
  /* סוג תוספת עם רשימה סגורה: בחירה אחת חובה, בלי טקסט ובלי חלוקה (kindTakesText) – גם בהצעה */
  const choices = !isList ? kindChoices(kind) : [];
  const picked = choices.includes(choice) ? choice : '';
  /* טקסט תוספות: בהזמנה בלבד, כשהשלב פעיל – ובסוג תוספת שאינו "ללא" ואינו הרכב קבוע (MIX) */
  const textFor = (c: MenuCategory, k: string, hasKinds: boolean, toppingText?: boolean) => mode === 'order' && !!toppingText && (!hasKinds || kindTakesText(c, k));
  const wantsText = !!item && !!cat && textFor(cat, kindId, kinds.length > 0, steps?.toppingText);
  const canSplit = !!steps?.split && wantsText;
  // משפחה עם כמה גרסאות ובלי תוספות: כמות ליד כל גרסה (ו"רגיל", אם מותר) והוספה אחת לכולן
  const bulkOpts: MenuOption[] = [...(varOpt ? [{ id: BASE, name: 'רגיל', active: true }] : []), ...vars];
  const bulkMode = !isList && !editKey && bulkOpts.length > 1 && !kinds.length && !wantsText;
  const optName = (v: MenuOption) => (item ? (v.id === BASE ? lineName(item) : lineName(item, v)) : v.name);
  const listed = useMemo(() => (cat && item ? priceFor(catalog, cat, item, kindId, vid) : {}), [catalog, cat, item, kindId, vid]);
  const unit = price === null ? listed.unit ?? 0 : money(price);
  const qn = digits(qty);

  /* וריאציה עם סוגי תוספת משלה (טבעונית – בלי בשרי): סוג תוספת שכבר לא זמין מתנקה, יחד עם המיקס שנבחר בו */
  useEffect(() => {
    if (!kindId || kinds.some((k) => k.id === kindId)) return;
    setKindId(kinds.length === 1 ? kinds[0].id : ''); setChoice('');
  }, [vid, itemId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cat) onCategory?.(fixedCategory(cat)); }, [cat?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active) return;
    if (other && active === OTHER) { setExtra('other'); return; }
    const c = cats.find((x) => fixedCategory(x) === active);
    if (c && (c.id !== cat?.id || extra)) { clearItem(); setCatId(c.id); setExtra(''); }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (category !== undefined) clearItem(); }, [category]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (extra === 'fee' && !fee) setExtra(''); }, [!fee]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- מעבר בין שלבים ---------- */
  const stepEls = () => [...(root.current?.querySelectorAll<HTMLElement>('[data-step]') ?? [])];
  const focusIn = (el?: Element | null) => (el?.querySelector<HTMLElement>('[aria-pressed="true"], button, input') ?? null)?.focus();
  const focusStep = (from: HTMLElement) => later(() => { const s = stepEls(); focusIn(s[s.findIndex((x) => x.contains(from)) + 1]); });
  const focusAfter = (id: string) => later(() => { const s = stepEls(); focusIn(s[s.findIndex((x) => x.dataset.step === id) + 1]); });
  const onOptKey = (e: KeyboardEvent<HTMLElement>) => {
    const group = (e.currentTarget as HTMLElement).closest('[data-step]');
    const opts = [...(group?.querySelectorAll<HTMLButtonElement>('button.mpk__opt') ?? [])];
    const i = opts.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    // RTL: חץ שמאלה = הבא
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length]?.focus(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length]?.focus(); }
  };
  /* לשוניות הקטגוריה: חצים עוברים ובוחרים (RTL: שמאלה = הבאה) */
  const onTabKey = (e: KeyboardEvent<HTMLElement>) => {
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const i = tabs.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = tabs[(i + d + tabs.length) % tabs.length];
    n.focus(); n.click();
  };

  /* ---------- בחירות ---------- */
  function clearItem() { setItemId(''); setVarId(''); setKindId(''); setTops(''); setChoice(''); setSplit(1); setParts(NO_PARTS); setPrice(null); setBulk({}); setErr(''); }
  const stopEdit = () => { if (editKey) { setEditKey(null); onCancelLoad?.(); } };
  /* סוג חדש: מה שעדיין תקף לו נשאר (סוג תוספת, תוספות, חלוקה), השאר מתנקה. סוג תוספת יחיד נבחר לבד */
  const selectItem = (c: MenuCategory, it: MenuItem, vId0 = '') => {
    // סוג שאפשר גם בלי וריאציה – "רגיל" כבר מסומן (הנפוץ); טבעונית וכו' – בלחיצה
    const vId = vId0 || (!isList && it.varOptional && itemSteps(c, it).variation && it.variations.some((v) => v.active) ? BASE : '');
    const nKinds = !isList ? itemKinds(c, it, realVar(vId)) : [];
    const k = nKinds.some((x) => x.id === kindId) ? kindId : nKinds.length === 1 ? nKinds[0].id : '';
    const nSteps = itemSteps(c, it);
    const text = textFor(c, k, nKinds.length > 0, nSteps.toppingText);
    setItemId(it.id); setVarId(vId); setKindId(k); setPrice(null); setBulk({}); setErr('');
    if (k !== kindId) setChoice('');
    if (!text) { setTops(''); setParts(NO_PARTS); }
    if (!(nSteps.split && text)) setSplit(1);
  };
  const selectKind = (k: string, el: HTMLElement) => {
    if (k !== kindId) setChoice('');
    setKindId(k); setPrice(null); setErr('');
    if (cat && !textFor(cat, k, true, steps?.toppingText)) { setTops(''); setParts(NO_PARTS); setSplit(1); }
    focusStep(el);
  };
  const pickCat = (id: string) => {
    stopEdit(); setExtra(''); setErr('');
    if (id !== cat?.id) { clearItem(); setCatId(id); }
    else { const c = cats.find((x) => x.id === id); if (c) onCategory?.(fixedCategory(c)); }
  };
  const pickExtra = (x: 'fee' | 'other') => { stopEdit(); setExtra(x); setErr(''); setPrice(null); setQty('1'); if (x === 'other') onCategory?.(OTHER); };

  /* ---------- חיפוש מנה ---------- */
  const hits = useMemo(() => searchMenu(menu, q, (c) => cats.includes(c) && (category === undefined || fixedCategory(c) === category)), [menu, q, cats, category]);
  const pickHit = (h: MenuHit) => {
    const c = cats.find((x) => x.id === h.catId);
    const it = c?.items.find((i) => i.id === h.itemId);
    setQ(''); setHitAt(0);
    if (!c || !it) return;
    stopEdit(); setExtra('');
    if (c.id !== cat?.id) setCatId(c.id);
    if (isList) { addList(c, it, h.varId ?? ''); if (h.varId || !itemSteps(c, it).variation || !it.variations.some((v) => v.active)) return; }
    selectItem(c, it, h.varId ?? '');
    const many = itemSteps(c, it).variation && it.variations.filter((v) => v.active).length > 1;
    // גרסה מתוך משפחה מרובה – ישר לשדה הכמות שלה; אחרת לשלב שאחרי מה שנבחר
    if (h.varId && many && !itemKinds(c, it).length && !(mode === 'order' && itemSteps(c, it).toppingText)) {
      later(() => root.current?.querySelector<HTMLInputElement>(`[data-bulk="${h.varId}"]`)?.focus());
    } else focusAfter(h.varId ? 'var' : 'type');
  };

  /* ---------- השורה ---------- */
  const makeLine = (c: MenuCategory, it: MenuItem, vId: string, n: number, u: number, manual: boolean, hit?: CatalogItem): Line => {
    const v = it.variations.find((x) => x.id === vId);
    const base = lineName(it, v);
    const name = mode === 'quote' ? quoteName(base, choices.length ? picked : kind?.name) : base;
    const partList = canSplit && split > 1 ? parts.slice(0, split).map((p) => p.trim()) : undefined;
    const fixedTops = mode === 'order' && it.fixed ? [it.fixed] : undefined;
    return {
      key: newId(), group: fixedCategory(c), name, qty: n, unitPrice: u || 0,
      ...(hit ? { itemId: hit.id } : {}),
      ...(manual ? { manualPrice: true } : {}),
      // לסניף – מה שבפיצה: התוספות, או ההרכב הקבוע. סוג התוספת (רמת המחיר) נשמר ב-toppingKind
      ...(partList ? { parts: partList } : { toppings: fixedTops ?? (choices.length ? (mode === 'order' ? [picked] : []) : pickedToppings(kind?.name ?? '', kindId, wantsText ? tops : '', !!kind?.composed)) }),
      menuId: it.id, ...(vId ? { menuVarId: vId } : {}), ...(kindId ? { toppingKind: kindId } : {}),
    };
  };
  const say = (msg: string) => { setAdded(''); later(() => setAdded(msg)); };
  /* מחירון: שורה למשפחה (בלי וריאציה) או חריג לווריאציה */
  const addList = (c: MenuCategory, it: MenuItem, vId: string) => {
    const v = it.variations.find((x) => x.id === vId);
    const line: Line = { key: newId(), group: fixedCategory(c), name: v ? lineName(it, v) : it.name.trim(), qty: 1, unitPrice: 0, menuId: it.id, ...(v ? { menuVarId: v.id } : {}) };
    if (onAdd(line) !== false) say(`נוסף: ${line.name}`);
    clearItem();
  };

  const add = () => {
    if (!cat || !item) { setErr('בחרו סוג'); return; }
    if (vars.length && !varId) { setErr('בחרו וריאציה'); return; }
    if (kinds.length && !kindId) { setErr('בחרו סוג תוספת'); return; }
    if (choices.length && !picked) { setErr(`בחרו מתוך "${kind?.name ?? ''}"`); return; }
    if (kinds.length && wantsText && (split === 1 ? !splitPart(tops).length : !parts.slice(0, split).some((p) => p.trim()))) { setErr('כתבו את התוספות'); return; }
    if (qn <= 0) { setErr('כתבו כמות'); return; }
    const manual = price !== null && unit !== (listed.unit ?? 0);
    const line = makeLine(cat, item, vid, qn, unit, manual, listed.line);
    if (editKey) {
      const keepFree = loadedFree.current && !unit;
      onUpdate?.(editKey, { ...line, key: editKey, ...(keepFree ? { free: true, manualPrice: undefined } : {}) });
      say(`עודכן: ${qn} ${line.name}`);
      setEditKey(null); onCancelLoad?.();
    } else if (onAdd(line) !== false) say(`נוסף: ${qn} ${line.name}`);
    // נשארים באותה משפחה (ובאותו סוג תוספת); תוספות וכמות מתאפסות, והווריאציה חוזרת ל"רגיל" (בסוג שאין לו רגיל – לבחירה מחדש)
    setVarId(varOpt ? BASE : ''); setTops(''); setChoice(''); setSplit(1); setParts(NO_PARTS); setQty('1'); setPrice(null); setErr(''); loadedFree.current = false;
    later(() => focusIn(root.current?.querySelector(vars.length ? '[data-step="var"]' : choices.length ? '[data-step="choice"]' : wantsText ? '[data-step="tops"]' : '[data-step="qty"]')));
  };
  const bulkPicks = bulkOpts.map((v) => ({ v, n: digits(bulk[v.id] ?? '') })).filter((x) => x.n > 0);
  const bulkSum = bulkPicks.reduce((t, x) => t + x.n, 0);
  const addBulk = () => {
    if (!cat || !item) return;
    if (!bulkPicks.length) { setErr('כתבו כמות לפחות לגרסה אחת'); return; }
    bulkPicks.forEach(({ v, n }) => { const h = priceFor(catalog, cat, item, kindId, realVar(v.id)); onAdd(makeLine(cat, item, realVar(v.id), n, h.unit ?? 0, false, h.line)); });
    say(`נוספו ${bulkSum} ${cat.name}: ${bulkPicks.map((x) => `${x.n} ${optName(x.v)}`).join(', ')}`);
    setBulk({}); setErr('');
    later(() => root.current?.querySelector<HTMLInputElement>('[data-bulk]')?.focus());
  };

  /* "אחר": מוצר כללי – שם בטקסט חופשי, כמות ומחיר (תמיד ידני) */
  const addOther = () => {
    const name = oName.trim();
    if (!name) { setErr('כתבו את שם המוצר'); return; }
    if (qn <= 0) { setErr('כתבו כמות'); return; }
    const u = price === null ? 0 : money(price);
    onAdd({ key: newId(), group: OTHER, name, qty: qn, unitPrice: u || 0, ...(u ? { manualPrice: true } : {}) });
    say(`נוסף: ${qn} ${name}`);
    setOName(''); setQty('1'); setPrice(null); setErr('');
    later(() => root.current?.querySelector<HTMLElement>('[data-step="oname"] input')?.focus());
  };

  /* ---------- טעינת שורה קיימת (עריכה / שכפול) ---------- */
  useEffect(() => {
    if (!load) return;
    const l = load.line;
    const ref = menuRef(menu, l);
    const it = ref?.item;
    if (!ref || !it || !ref.cat.active || !it.active || !cats.includes(ref.cat)) {
      setErr('המנה הזו לא בתפריט הפעיל – אפשר לשנות כמות ומחיר ברשימה');
      onCancelLoad?.();
      return;
    }
    const k = l.toppingKind && itemKinds(ref.cat, it, ref.varId).some((x) => x.id === l.toppingKind) ? l.toppingKind : '';
    const kName = ref.cat.toppingKinds.find((x) => x.id === k)?.name;
    const plain = !ref.varId && it.varOptional && it.variations.some((v) => v.active) ? BASE : ref.varId;
    setExtra(''); setCatId(ref.cat.id); setItemId(it.id); setVarId(plain); setKindId(k); setBulk({}); setErr('');
    // סוג עם רשימת בחירה: הבחירה מהתוספות (הזמנה) או מסוף השם (הצעה); בשורה ישנה בלי בחירה – בוחרים מחדש
    const ch = kindChoices(ref.cat.toppingKinds.find((x) => x.id === k));
    setChoice(ch.find((c) => l.toppings?.[0] === c || l.name.trim().endsWith(` ${c}`)) ?? '');
    if (ch.length) { setSplit(1); setParts(NO_PARTS); setTops(''); }
    else if (l.parts?.length) { setSplit(l.parts.length as Split); setParts([...l.parts, ...NO_PARTS].slice(0, 4)); setTops(''); }
    else {
      const t = [...(l.toppings ?? [])];
      if (kName && t[0] === kName) t.shift(); // שורה ישנה – שם הסוג נכתב לפני התוספות
      if (it.fixed && t[0] === it.fixed) t.shift();
      setSplit(1); setParts(NO_PARTS); setTops(t.join(', '));
    }
    const h = priceFor(catalog, ref.cat, it, k, ref.varId);
    // מחיר שלא מהמחירון של היום (ידני, או מהצעה / מחירון קודם) נשאר כמו שהוא
    setPrice(l.manualPrice || l.free || (l.unitPrice > 0 && l.unitPrice !== (h.unit ?? 0)) ? String(l.unitPrice || 0) : null);
    loadedFree.current = !!l.free;
    setQty(String(l.qty || 1));
    setEditKey(load.as === 'edit' ? l.key : null);
    onCategory?.(fixedCategory(ref.cat));
    later(() => {
      root.current?.scrollIntoView({ block: 'nearest' });
      root.current?.querySelector<HTMLElement>('[data-step="qty"] input')?.focus();
    });
  }, [load?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  if ((!cats.length && !other && !fee) || (category !== undefined && !cat)) return null;

  /* מה ייכנס לשורה – לפני ההוספה */
  const preview = () => {
    if (!item || (vars.length && !varId) || (kinds.length && !kindId)) return null;
    const v = item.variations.find((x) => x.id === vid);
    const name = mode === 'quote' ? quoteName(lineName(item, v), choices.length ? picked : kind?.name) : lineName(item, v);
    const detail = mode !== 'order' ? '' : item.fixed ? item.fixed : choices.length ? picked
      : canSplit && split > 1 ? partsText(parts.slice(0, split).map((p) => p.trim())) : pickedToppings(kind?.name ?? '', kindId, wantsText ? tops : '', !!kind?.composed).join(', ') || (kindId === 'without' ? kind?.name ?? '' : '');
    return <>{qn > 0 ? <Ltr>{qn}</Ltr> : '—'} × <b>{name}</b>{detail && <> — {detail}</>}</>;
  };
  const priceTag = price !== null ? SOURCE_LABEL.manual : listed.unit ? SOURCE_LABEL[listed.source ?? 'list'] : SOURCE_LABEL.missing;
  const addLabel = editKey ? 'עדכן שורה' : qn > 0 ? `הוסף ${qn} ${qn === 1 ? 'יחידה' : 'יחידות'}` : 'הוסף';

  return (
    <div className={`mpk ${category !== undefined ? 'mpk--inline' : ''} ${editKey ? 'is-editing' : ''}`} ref={root} role="group" aria-label="בוחר פריטים">
      <div className="mpk__top">
        {category === undefined && <div className="mpk__cats" role="tablist" aria-label="קטגוריה" onKeyDown={onTabKey}>
          {cats.map((c) => {
            const n = counts?.(fixedCategory(c)) ?? 0; const on = !extra && c.id === cat?.id; const isBad = bad?.(fixedCategory(c));
            return <button key={c.id} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className={`${on ? 'is-on' : ''} ${isBad ? 'is-bad' : ''}`} onClick={() => pickCat(c.id)}>
              {c.name}{n > 0 && <span className="mpk__n"><Ltr>{n}</Ltr></span>}{isBad && <span className="sr-only"> – יש שורה חסרה</span>}
            </button>;
          })}
          {other && (() => { const n = counts?.(OTHER) ?? 0; const on = extra === 'other'; const isBad = bad?.(OTHER); return (
            <button type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className={`${on ? 'is-on' : ''} ${isBad ? 'is-bad' : ''}`} onClick={() => pickExtra('other')}>
              אחר{n > 0 && <span className="mpk__n"><Ltr>{n}</Ltr></span>}{isBad && <span className="sr-only"> – יש שורה חסרה</span>}
            </button>
          ); })()}
          {fee && (
            <button type="button" role="tab" aria-selected={extra === 'fee'} tabIndex={extra === 'fee' ? 0 : -1} className={extra === 'fee' ? 'is-on' : ''} onClick={() => pickExtra('fee')}>
              משלוח{money(fee.amount) > 0 && <span className="mpk__n"><Ltr>{fmtMoney(money(fee.amount))}</Ltr></span>}
            </button>
          )}
        </div>}
        <div className="mpk__search">
          <Search size={16} aria-hidden="true" className="mpk__search-ic" />
          <input className="input input--sm" value={q} placeholder="חיפוש מנה…" aria-label="חיפוש מנה בתפריט" autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={hits.length > 0} aria-controls="mpk-hits" aria-autocomplete="list" aria-activedescendant={hits.length ? `mpk-hit-${hitAt}` : undefined}
            onChange={(e) => { setQ(e.target.value); setHitAt(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setHitAt((i) => (i + 1) % hits.length); }
              if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setHitAt((i) => (i - 1 + hits.length) % hits.length); }
              if (e.key === 'Enter') { e.preventDefault(); if (hits[hitAt]) pickHit(hits[hitAt]); }
              if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); }
            }} />
          {q && <button type="button" className="icon-btn icon-btn--sm mpk__search-x" aria-label="נקה חיפוש" onClick={() => setQ('')}><X size={14} /></button>}
          {q.trim().length >= 2 && (
            <ul className="mpk__hits" id="mpk-hits" role="listbox" aria-label="תוצאות חיפוש">
              {hits.map((h, i) => (
                <li key={`${h.itemId}-${h.varId ?? ''}`} id={`mpk-hit-${i}`} role="option" aria-selected={i === hitAt} className={i === hitAt ? 'is-active' : ''}
                  onMouseEnter={() => setHitAt(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pickHit(h)}>
                  <b>{h.name}</b><span className="mpk__hit-path">{h.path}</span>
                </li>
              ))}
              {!hits.length && <li className="mpk__hits-none" role="option" aria-selected={false} aria-disabled="true">לא נמצאה מנה "{q.trim()}"</li>}
            </ul>
          )}
        </div>
      </div>

      {extra === 'other' && (
        <div className="mpk__tray">
          <Step id="oname" label="מוצר">
            <input className="input input--sm mpk__tops" value={oName} onChange={(e) => { setOName(e.target.value); setErr(''); }} aria-label="שם המוצר"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); focusStep(e.currentTarget); } }} />
          </Step>
          <Step id="qty" label="כמות ומחיר">
            <input className="input input--sm input--ltr mpk__qty" inputMode="numeric" value={qty} onChange={(e) => { setQty(e.target.value.replace(/\D/g, '')); setErr(''); }} aria-label="כמות"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); addOther(); } }} />
            <span className="mpk__x" aria-hidden="true">×</span>
            <input className="input input--sm input--ltr mpk__price" inputMode="decimal" value={price ?? ''} placeholder="₪" onChange={(e) => setPrice(e.target.value)} aria-label="מחיר ליחידה"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); addOther(); } }} />
            {qn > 0 && money(price ?? '') > 0 && <span className="mpk__sum"><Ltr>{fmtMoney(qn * money(price ?? ''))}</Ltr></span>}
            <Button size="sm" variant="secondary" type="button" icon={<Plus size={16} />} onClick={addOther}>{qn > 0 ? `הוסף ${qn} ${qn === 1 ? 'יחידה' : 'יחידות'}` : 'הוסף'}</Button>
          </Step>
          {err && <p className="mpk__err" role="alert">{err}</p>}
        </div>
      )}
      {extra === 'fee' && fee && (
        <div className="mpk__tray">
          <Step id="fee" label="סוג משלוח">
            {fee.options.map((o) => (
              <Opt key={o.id} on={fee.chosen === o.id} onKey={onOptKey} onPick={() => fee.onPick(o)}>{o.name}{o.price ? <> · <Ltr>{fmtMoney(o.price)}</Ltr></> : null}</Opt>
            ))}
            <Opt on={!fee.chosen && !money(fee.amount)} onKey={onOptKey} onPick={() => fee.onPick(null)}>בלי דמי משלוח</Opt>
          </Step>
          <Step id="feeamt" label="דמי משלוח">
            <input className="input input--sm input--ltr mpk__price" inputMode="decimal" value={fee.amount} placeholder="₪" onChange={(e) => fee.onAmount(e.target.value)} aria-label="דמי משלוח (₪)" />
          </Step>
        </div>
      )}
      {cat && !extra && (
        <div className="mpk__tray">
          {editKey && <p className="mpk__editing" role="status">עריכת שורה קיימת – שנו ולחצו "עדכן שורה"</p>}
          <Step id="type" label="סוג">
            {items.length ? items.map((i) => <Opt key={i.id} on={i.id === itemId} onKey={onOptKey} onPick={(el) => {
              const many = itemSteps(cat, i).variation && i.variations.some((v) => v.active);
              if (isList && !many) addList(cat, i, '');
              else { selectItem(cat, i); focusStep(el); }
            }}>{i.name}</Opt>) : <span className="muted">אין סוגים בתפריט</span>}
          </Step>
          {item && vars.length > 0 && (bulkMode ? (
            <Step id="var" label="כמות לכל גרסה">
              <span className="mpk__bulk">
                {bulkOpts.map((v) => {
                  const h = priceFor(catalog, cat, item, kindId, realVar(v.id));
                  const n = digits(bulk[v.id] ?? '');
                  return (
                    <label key={v.id} className={`mpk__bulk-row ${n > 0 ? 'is-on' : ''}`}>
                      <input className="input input--sm input--ltr mpk__qty" inputMode="numeric" data-bulk={v.id} value={bulk[v.id] ?? ''} placeholder="0" aria-label={`כמות – ${optName(v)}`}
                        onChange={(e) => { setBulk((b) => ({ ...b, [v.id]: e.target.value.replace(/\D/g, '') })); setErr(''); }}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
                          e.preventDefault();
                          const all = [...(root.current?.querySelectorAll<HTMLInputElement>('[data-bulk]') ?? [])];
                          const next = all[all.indexOf(e.currentTarget) + 1];
                          if (next) next.focus(); else root.current?.querySelector<HTMLButtonElement>('[data-bulk-add]')?.focus();
                        }} />
                      <span className="mpk__bulk-name">{optName(v)}</span>
                      <span className="mpk__bulk-price">{h.unit ? <Ltr>{fmtMoney(h.unit)}</Ltr> : <span className="muted">חסר מחיר</span>}</span>
                    </label>
                  );
                })}
              </span>
            </Step>
          ) : (
            <Step id="var" label="וריאציה">
              {isList && <Opt on={false} onKey={onOptKey} onPick={() => addList(cat, item, '')}>כל ה{item.name} <span className="muted">· מחיר למשפחה</span></Opt>}
              {varOpt && !isList && <Opt on={varId === BASE} onKey={onOptKey} onPick={(el) => { setVarId(BASE); setPrice(null); setErr(''); focusStep(el); }}>רגיל</Opt>}
              {vars.map((v) => <Opt key={v.id} on={v.id === varId} onKey={onOptKey} onPick={(el) => { if (isList) addList(cat, item, v.id); else { setVarId(v.id); setPrice(null); setErr(''); focusStep(el); } }}>{v.name}</Opt>)}
            </Step>
          ))}
          {item?.fixed && mode !== 'list' && (
            <Step id="fixed" label="הרכב"><span className="mpk__fixed">{item.fixed}</span></Step>
          )}
          {kinds.length > 0 && (
            <Step id="kind" label="סוג תוספת">
              {kinds.map((k) => <Opt key={k.id} on={k.id === kindId} onKey={onOptKey} onPick={(el) => selectKind(k.id, el)}>{k.name}</Opt>)}
            </Step>
          )}
          {choices.length > 0 && (
            <Step id="choice" label={kind?.name ?? ''}>
              {choices.map((c) => <Opt key={c} on={c === picked} onKey={onOptKey} onPick={(el) => { setChoice(c); setErr(''); focusStep(el); }}>{c}</Opt>)}
            </Step>
          )}
          {canSplit && (
            <Step id="split" label="חלוקה">
              {SPLIT.map(([n, l]) => <Opt key={n} on={split === n} onKey={onOptKey} onPick={(el) => { setSplit(n); focusStep(el); }}>{l}</Opt>)}
            </Step>
          )}
          {wantsText && (
            <Step id="tops" label="תוספות">
              {split === 1
                ? <input className="input input--sm mpk__tops" value={tops} onChange={(e) => { setTops(e.target.value); setErr(''); }} aria-label="תוספות"
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); focusStep(e.currentTarget); } }} />
                : Array.from({ length: split }, (_, i) => (
                  <input key={i} className="input input--sm mpk__part" value={parts[i]} aria-label={`${split === 2 ? 'חצי' : 'רבע'} ${i + 1}`} placeholder={`${split === 2 ? 'חצי' : 'רבע'} ${i + 1}`}
                    onChange={(e) => setParts((ps) => ps.map((p, j) => (j === i ? e.target.value : p)))} onFocus={() => setPart(i)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const n = e.currentTarget.nextElementSibling as HTMLInputElement | null; if (n?.tagName === 'INPUT') n.focus(); else focusStep(e.currentTarget); } }} />
                ))}
              {/* רשימת התוספות מהתפריט (אם הוגדרה): לחיצה מוסיפה לשדה / לחלק שבעריכה; ההקלדה החופשית נשארת */}
              {(cat.toppings ?? []).some((t) => t.trim()) && (() => {
                const cur = split === 1 ? tops : parts[Math.min(part, split - 1)] ?? '';
                const used = splitPart(cur);
                const addTop = (t: string) => {
                  const next = `${[...splitPart(cur), t].join(', ')}, `;
                  if (split === 1) setTops(next); else setParts((ps) => ps.map((p, j) => (j === Math.min(part, split - 1) ? next : p)));
                  setErr('');
                };
                return (
                  <span className="mpk__chips" role="group" aria-label={split === 1 ? 'הוספת תוספת' : `הוספת תוספת ל${split === 2 ? 'חצי' : 'רבע'} ${Math.min(part, split - 1) + 1}`}>
                    {[...new Set((cat.toppings ?? []).map((t) => t.trim()).filter(Boolean))].filter((t) => !used.includes(t)).map((t) => (
                      <button key={t} type="button" className="mpk__chip" onMouseDown={(e) => e.preventDefault()} onClick={() => addTop(t)}>{t}</button>
                    ))}
                  </span>
                );
              })()}
            </Step>
          )}
          {!isList && item && bulkMode && (
            <Step id="qty" label="">
              <Button size="sm" variant="secondary" type="button" icon={<Plus size={16} />} data-bulk-add onClick={addBulk} disabled={!bulkSum}>
                {bulkSum ? `הוסף ${bulkSum} ${cat.name}` : 'הוסף'}
              </Button>
              {bulkPicks.length > 1 && <span className="muted">{bulkPicks.length} שורות</span>}
            </Step>
          )}
          {!isList && !bulkMode && (
            <Step id="qty" label="כמות ומחיר">
              <input className="input input--sm input--ltr mpk__qty" inputMode="numeric" value={qty} onChange={(e) => { setQty(e.target.value.replace(/\D/g, '')); setErr(''); }} aria-label="כמות"
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); add(); } }} />
              <span className="mpk__x" aria-hidden="true">×</span>
              <input className={`input input--sm input--ltr mpk__price ${price !== null ? 'is-manual' : ''}`} inputMode="decimal" value={price ?? (listed.unit ? String(listed.unit) : '')} placeholder="₪"
                onChange={(e) => setPrice(e.target.value)} aria-label="מחיר ליחידה" aria-describedby="mpk-src"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); add(); } }} />
              {item && <span id="mpk-src" className={`mpk__src ${!unit ? 'is-missing' : ''}`}>{priceTag}</span>}
              {qn > 0 && unit > 0 && <span className="mpk__sum"><Ltr>{fmtMoney(qn * unit)}</Ltr></span>}
              <Button size="sm" variant={editKey ? 'primary' : 'secondary'} type="button" icon={<Plus size={16} />} onClick={() => add()}>{addLabel}</Button>
              {editKey && <button type="button" className="link" onClick={() => { stopEdit(); clearItem(); setQty('1'); }}>בטל עריכה</button>}
            </Step>
          )}
          {!isList && !bulkMode && preview() && <p className="mpk__preview"><span className="mpk__preview-k">ייכנס:</span> {preview()}</p>}
          {err && <p className="mpk__err" role="alert">{err}</p>}
        </div>
      )}
      {!cat && err && <p className="mpk__err" role="alert">{err}</p>}
      <span className="sr-only" role="status">{added}</span>
    </div>
  );
}

function Step({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="mpk__row" data-step={id} role={label ? 'group' : undefined} aria-label={label || undefined}>
      <span className="mpk__label">{label}</span>
      <span className="mpk__opts">{children}</span>
    </div>
  );
}
function Opt({ on, onPick, onKey, children }: { on: boolean; onPick: (el: HTMLElement) => void; onKey: (e: KeyboardEvent<HTMLElement>) => void; children: ReactNode }) {
  return <button type="button" className={`mpk__opt ${on ? 'is-on' : ''}`} aria-pressed={on} onKeyDown={onKey} onClick={(e) => onPick(e.currentTarget)}>{children}</button>;
}
