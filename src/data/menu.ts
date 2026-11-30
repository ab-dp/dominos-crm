/* התפריט (settings/menu): עץ עם שלבים קבועים – קטגוריה ← סוג ← וריאציה ← סוג תוספת ← טקסט תוספות ← חלוקה.
   בלי מחירים (המחירים במחירונים). כולם קוראים, רק מנהל משנה (settings/{key} בכללים). מסמך אחד.
   בשלב הזה רק העורך – הבוחר בהזמנה (שלב 7ג) יקרא מכאן. השם נשמר כטקסט בהזמנה, אז שינוי בתפריט לא משנה הזמנות עבר. */
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { CATEGORIES, OTHER } from './types';

/* label – "שם בשורה" (רשות): השם שיופיע בשורת ההזמנה, בהצעה ובפירוט לסניף. ריק = השם עצמו (סוג + וריאציה).
   composed – בסוג תוספת בלבד: הרכב קבוע – בלי טקסט תוספות וחלוקה, ושם הסוג נכנס לשורה.
   choices – בסוג תוספת בלבד: רשימה סגורה לבחירה (למשל המיקסים של "תוספת MIX בשרי"). בחירה אחת חובה, בלי טקסט תוספות ובלי חלוקה;
   הבחירה נכנסת לשורה במקום התוספות. גוברת על composed */
/* kinds – בווריאציה בלבד (רשות): אילו סוגי תוספת זמינים לה (מזהים), מתוך הזמינים לסוג. ריק = כמו הסוג. למשל טבעונית – בלי תוספת בשרית */
export type MenuOption = { id: string; name: string; active: boolean; label?: string; composed?: boolean; choices?: string[]; kinds?: string[] };
export type MenuSteps = { variation: boolean; toppingKind: boolean; toppingText: boolean; split: boolean };
/* שלב 12 – לכל סוג (רשות; ריק = כמו הקטגוריה):
   steps – אילו שלבים מוצגים לסוג הזה. kinds – אילו סוגי תוספת זמינים לו (מזהים). fixed – הרכב קבוע (למשל MIX בשרית):
   בלי סוג תוספת, טקסט וחלוקה, וההרכב נכנס לשורה כמו שהוא */
/* varOptional – אפשר גם בלי וריאציה ("רגיל"), למשל משפחתית / משפחתית טבעונית */
export type MenuItem = MenuOption & { variations: MenuOption[]; steps?: Partial<MenuSteps>; kinds?: string[]; fixed?: string; varOptional?: boolean };
/* toppings – רשימת תוספות לבחירה מהירה (רשות): צ'יפים מתחת לשדה התוספות; הטקסט החופשי נשאר */
export type MenuCategory = { id: string; name: string; active: boolean; steps: MenuSteps; items: MenuItem[]; toppingKinds: MenuOption[]; toppings?: string[] };
export type Menu = { categories: MenuCategory[] };

export const STEP_LABEL: Record<keyof MenuSteps, { title: string; hint: string }> = {
  variation: { title: 'וריאציה', hint: '' },
  toppingKind: { title: 'סוג תוספת', hint: '' },
  toppingText: { title: 'טקסט תוספות', hint: '' },
  split: { title: 'חלוקה', hint: '' },
};

export const newMenuId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const opt = (id: string, name: string): MenuOption => ({ id, name, active: true });
const item = (id: string, name: string, variations: MenuOption[] = []): MenuItem => ({ ...opt(id, name), variations });
const NO_STEPS: MenuSteps = { variation: false, toppingKind: false, toppingText: false, split: false };
const simple = (id: string, name: string): MenuCategory => ({ id, name, active: true, steps: NO_STEPS, items: [], toppingKinds: [] });

/* ברירת מחדל – לפי התוכנית. השמות כמו שהנציגים כותבים היום; מנהל משלים ומתקן בעורך */
export const DEFAULT_MENU: Menu = {
  categories: [
    {
      id: 'pizza', name: 'פיצות', active: true,
      steps: { variation: true, toppingKind: true, toppingText: true, split: true },
      items: [item('personal', 'אישית'), item('family', 'משפחתית'), item('family-thick', 'משפחתית עבה'), item('family-thin', 'משפחתית דקה'),
        item('volcano', 'וולקנו'), item('extra', 'אקסטרה'), item('cheesy', "צ'יזי קראסט")],
      toppingKinds: [opt('with', 'עם תוספת'), opt('without', 'ללא'), opt('meat', 'בשרית'), opt('mix', 'מיקס')],
    },
    simple('sides', 'ליד הפיצה'), simple('sandwiches', 'כריכים'), simple('desserts', 'קינוחים'), simple('drinks', 'משקאות'),
  ],
};
/* קטגוריות מערכת שלא נערכות כאן: משלוח (המנגנון הקיים – דמי משלוח ומדרגות) ו"שונות" (מוצר חופשי) */
export const SYSTEM_CATEGORIES = [{ id: 'delivery', name: 'משלוח' }, { id: 'misc', name: 'שונות' }];

/* קריאה בטוחה של מסמך שנשמר: רק אובייקטים, מזהה יציב (לפי מיקום) כשחסר, בלי מזהים כפולים, ורק השלבים המוכרים */
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
/* רשימת בחירה בסוג תוספת: טקסט, בלי רווחים מיותרים, בלי כפולים וריקים – ורק כשיש בה משהו */
export function cleanChoices(v: unknown): Pick<MenuOption, 'choices'> {
  const c = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 60) : [];
  return c.length ? { choices: c } : {};
}
function opts(v: unknown, prefix: string): MenuOption[] {
  const seen = new Set<string>();
  return arr(v).map((x, i) => ({ id: typeof x.id === 'string' && x.id ? x.id : `${prefix}-${i}`, name: typeof x.name === 'string' ? x.name : '', active: x.active !== false,
    ...(typeof x.label === 'string' && x.label.trim() ? { label: x.label.trim() } : {}), ...(x.composed === true ? { composed: true } : {}), ...cleanChoices(x.choices) }))
    .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}
/* השדות של שלב 12 – רק כשיש בהם משהו, כך שמסמך ישן נקרא בדיוק כמו קודם */
const STEP_KEYS: (keyof MenuSteps)[] = ['variation', 'toppingKind', 'toppingText', 'split'];
function itemExtras(raw: Record<string, unknown>): Pick<MenuItem, 'steps' | 'kinds' | 'fixed' | 'varOptional'> {
  const st = raw.steps && typeof raw.steps === 'object' ? raw.steps as Record<string, unknown> : null;
  const steps = st ? Object.fromEntries(STEP_KEYS.filter((k) => typeof st[k] === 'boolean').map((k) => [k, st[k]])) as Partial<MenuSteps> : {};
  const kinds = Array.isArray(raw.kinds) ? raw.kinds.filter((k): k is string => typeof k === 'string' && !!k) : [];
  const fixed = typeof raw.fixed === 'string' ? raw.fixed.trim() : '';
  return { ...(Object.keys(steps).length ? { steps } : {}), ...(kinds.length ? { kinds } : {}), ...(fixed ? { fixed } : {}), ...(raw.varOptional === true ? { varOptional: true } : {}) };
}
/* סוגי התוספת של וריאציה – רק כשיש (מסמך ישן נקרא כמו קודם) */
function varKinds(raw?: Record<string, unknown>): Pick<MenuOption, 'kinds'> {
  const k = Array.isArray(raw?.kinds) ? [...new Set(raw!.kinds.filter((x): x is string => typeof x === 'string' && !!x))] : [];
  return k.length ? { kinds: k } : {};
}
const cleanToppings = (v: unknown): Pick<MenuCategory, 'toppings'> => {
  const t = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean))].slice(0, 120) : [];
  return t.length ? { toppings: t } : {};
};
export function normalize(d: unknown): Menu {
  const cats = arr((d as { categories?: unknown })?.categories);
  if (!cats.length) return DEFAULT_MENU;
  const base = opts(cats, 'c');
  return {
    categories: base.map((c) => {
      const raw = cats.find((x) => x.id === c.id) ?? cats[base.indexOf(c)] ?? {};
      const st = (raw.steps && typeof raw.steps === 'object' ? raw.steps : {}) as Partial<MenuSteps>;
      const items = opts(raw.items, `${c.id}-i`);
      const rawItems = arr(raw.items);
      return {
        ...c,
        steps: { variation: !!st.variation, toppingKind: !!st.toppingKind, toppingText: !!st.toppingText, split: !!st.split },
        items: items.map((it, i) => {
          const raw = rawItems.find((x) => x.id === it.id) ?? rawItems[i] ?? {};
          const rawVars = arr(raw.variations);
          return { ...it, variations: opts(raw.variations, `${it.id}-v`).map((v, j) => ({ ...v, ...varKinds(rawVars.find((x) => x.id === v.id) ?? rawVars[j]) })), ...itemExtras(raw) };
        }),
        toppingKinds: opts(raw.toppingKinds, `${c.id}-t`),
        ...cleanToppings(raw.toppings),
      };
    }),
  };
}

export function useMenu() {
  const [state, setState] = useState<{ menu: Menu; saved: boolean; loading: boolean; error: string }>({ menu: DEFAULT_MENU, saved: false, loading: true, error: '' });
  useEffect(() => onSnapshot(doc(db, 'settings', 'menu'),
    (s) => setState({ menu: s.exists() ? normalize(s.data()) : DEFAULT_MENU, saved: s.exists(), loading: false, error: '' }),
    () => setState((x) => ({ ...x, loading: false, error: 'אין הרשאה או אין חיבור' }))), []);
  return state;
}

/* מה תקין לשמירה: שם לכל קטגוריה / סוג / אפשרות, בלי שמות כפולים באותה רמה */
export function menuProblem(m: Menu): string {
  const dup = (xs: MenuOption[]) => { const seen = new Set<string>(); for (const x of xs) { const k = x.name.trim(); if (seen.has(k)) return k; seen.add(k); } return ''; };
  for (const c of m.categories) {
    if (!c.name.trim()) return 'יש קטגוריה בלי שם';
    for (const i of c.items) { if (!i.name.trim()) return `ב"${c.name}" יש סוג בלי שם`; if (i.variations.some((v) => !v.name.trim())) return `ב"${i.name}" יש וריאציה בלי שם`; }
    if (c.toppingKinds.some((t) => !t.name.trim())) return `ב"${c.name}" יש סוג תוספת בלי שם`;
    const d = dup(c.items) || c.items.map((i) => dup(i.variations)).find(Boolean) || dup(c.toppingKinds);
    if (d) return `השם "${d}" מופיע פעמיים ב"${c.name}"`;
  }
  const dc = dup(m.categories);
  return dc ? `הקטגוריה "${dc}" מופיעה פעמיים` : '';
}

const summary = (m: Menu) => m.categories.map((c) => `${c.name}: ${c.items.length}`).join(' · ').slice(0, 500);
export async function saveMenu(next: Menu, before: Menu) {
  const u = auth.currentUser!;
  // Firestore לא מקבל undefined – שדות רשות שהתרוקנו לא נשמרים בכלל
  const opt = <T extends MenuOption>({ label, composed, choices, ...o }: T) => ({ ...o, name: o.name.trim(), ...(label?.trim() ? { label: label.trim() } : {}), ...(composed ? { composed: true } : {}), ...cleanChoices(choices) });
  const variation = ({ kinds, ...v }: MenuOption) => ({ ...opt(v), ...varKinds({ kinds }) });
  const clean: Menu = { categories: next.categories.map(({ toppings, ...c }) => ({
    ...c, name: c.name.trim(),
    items: c.items.map(({ steps, kinds, fixed, varOptional, ...i }) => ({
      ...opt(i), variations: i.variations.map(variation),
      ...(steps && Object.keys(steps).length ? { steps } : {}), ...(kinds?.length ? { kinds } : {}), ...(fixed?.trim() ? { fixed: fixed.trim() } : {}),
      ...(varOptional ? { varOptional: true } : {}),
    })),
    toppingKinds: c.toppingKinds.map(opt),
    ...cleanToppings(toppings),
  })) };
  const batch = writeBatch(db);
  batch.set(doc(db, 'settings', 'menu'), { ...clean, updatedAt: serverTimestamp(), updatedBy: u.uid });
  batch.set(doc(collection(db, 'auditLog')), {
    entity: 'settings', entityId: 'menu', action: 'update', before: { categories: summary(before) },
    after: { categories: summary(clean) },
    source: 'form', by: u.uid, byName: u.displayName ?? u.email ?? '', at: serverTimestamp(), ok: true,
  });
  await batch.commit();
}

/* ---------- שלב 12: עזרים משותפים לבוחר, למחירון ולתצוגה ---------- */

/* קטגוריית התפריט ← הקבוצה שנשמרת בשורה. חמש הקבועות לפי מזהה (שינוי שם בתפריט לא מוציא שורות ל"אחר"),
   קטגוריה שנוספה בתפריט (למשל "רטבים ועוד") – לפי השם שלה. "אחר" / "משלוח" שמורים */
const FIXED: Record<string, string> = { pizza: 'פיצות', sides: 'ליד הפיצה', sandwiches: 'כריכים', desserts: 'קינוחים', drinks: 'משקאות' };
const RESERVED = [OTHER, 'משלוח', 'כללי', ''];
export const fixedCategory = (c: Pick<MenuCategory, 'id' | 'name'>) => {
  if (FIXED[c.id]) return FIXED[c.id];
  const n = c.name.trim();
  return CATEGORIES.includes(n) || !RESERVED.includes(n) ? n : OTHER;
};

/* השלבים של סוג מסוים: של הקטגוריה, ועליהם מה שהוגדר לסוג. הרכב קבוע – בלי סוג תוספת, טקסט וחלוקה */
export function itemSteps(cat: MenuCategory, item?: MenuItem): MenuSteps {
  const s = { ...cat.steps, ...(item?.steps ?? {}) };
  return item?.fixed ? { ...s, toppingKind: false, toppingText: false, split: false } : s;
}
/* סוגי התוספת הזמינים לסוג (פעילים בלבד; רשימה ריקה בסוג = כל סוגי הקטגוריה), ואם נבחרה וריאציה עם רשימה משלה – רק מה שבה */
export function itemKinds(cat: MenuCategory, item?: MenuItem, varId = ''): MenuOption[] {
  if (!itemSteps(cat, item).toppingKind) return [];
  const all = cat.toppingKinds.filter((k) => k.active);
  const forItem = item?.kinds?.length ? all.filter((k) => item.kinds!.includes(k.id)) : all;
  const vk = varId ? item?.variations.find((v) => v.id === varId)?.kinds : undefined;
  const forVar = vk?.length ? forItem.filter((k) => vk.includes(k.id)) : forItem;
  return forVar.length ? forVar : forItem; // רשימה שכל הסוגים בה הושבתו – כמו הסוג, לא בוחר ריק
}
/* רשימת הבחירה של סוג תוספת (גם בטיוטה בעורך, עם שורות ריקות באמצע ההקלדה) */
export const kindChoices = (k?: Pick<MenuOption, 'choices'>) => [...new Set((k?.choices ?? []).map((x) => x.trim()).filter(Boolean))];
/* טקסט תוספות: לא ב"ללא", לא בסוג תוספת עם הרכב קבוע ולא בסוג עם רשימת בחירה */
export const kindTakesText = (cat: Pick<MenuCategory, 'toppingKinds'>, kindId: string) => {
  const k = cat.toppingKinds.find((x) => x.id === kindId);
  return !!kindId && kindId !== 'without' && !k?.composed && !kindChoices(k).length;
};

/* השם בשורה: "שם בשורה" של הווריאציה, אחרת ("שם בשורה" של הסוג או שמו) + שם הווריאציה */
export const lineName = (item: Pick<MenuItem, 'name' | 'label'>, v?: Pick<MenuOption, 'name' | 'label'>) =>
  v?.label?.trim() || [item.label?.trim() || item.name.trim(), v?.name.trim()].filter(Boolean).join(' ');

/* חיפוש מנה בכל הקטגוריות הפעילות: סוגים, וריאציות ו"שם בשורה". רק מהתפריט – לא מהיסטוריה */
export type MenuHit = { catId: string; itemId: string; varId?: string; name: string; path: string };
const plain = (s: string) => s.replace(/["'׳״\-–]/g, '').replace(/\s+/g, ' ').trim();
export function searchMenu(menu: Menu, q: string, only?: (c: MenuCategory) => boolean): MenuHit[] {
  const t = plain(q);
  if (t.length < 2) return [];
  const words = t.split(' ');
  const fits = (...texts: (string | undefined)[]) => { const h = plain(texts.filter(Boolean).join(' ')); return words.every((w) => h.includes(w)); };
  const out: MenuHit[] = [];
  menu.categories.filter((c) => c.active && (!only || only(c))).forEach((c) => c.items.filter((i) => i.active).forEach((i) => {
    const vars = itemSteps(c, i).variation ? i.variations.filter((v) => v.active) : [];
    if (fits(i.name, i.label, c.name)) out.push({ catId: c.id, itemId: i.id, name: i.name, path: c.name });
    vars.forEach((v) => { if (fits(i.name, i.label, v.name, v.label)) out.push({ catId: c.id, itemId: i.id, varId: v.id, name: lineName(i, v), path: `${c.name} · ${i.name}` }); });
  }));
  return out.slice(0, 12);
}

/* ---------- בדיקת התפריט (שלב 12): מה מקשה על הנציג, ותיקון בלחיצה (על הטיוטה – נשמר רק ב"שמור תפריט") ---------- */
export type MenuIssue = { key: string; text: string; fix: string; apply: (m: Menu) => Menu };
const mapItems = (m: Menu, catId: string, f: (i: MenuItem) => MenuItem): Menu => ({ categories: m.categories.map((c) => (c.id === catId ? { ...c, items: c.items.map(f) } : c)) });
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
/* שם וריאציה שחוזר על שם הסוג ("אצבעות מוצרלה טבעוני" ב"אצבעות מוצרלה", "קראסט מוצרלה" ב"צ'יזי קראסט") – בלי החזרה */
export function trimVariation(itemName: string, varName: string): string {
  const iw = words(itemName), vw = words(varName);
  if (vw.length > iw.length && iw.every((w, i) => vw[i] === w)) return vw.slice(iw.length).join(' ');
  if (vw.length > 1 && vw[0] === iw[iw.length - 1]) return vw.slice(1).join(' ');
  return varName.trim();
}
const MODIFIER = /^(טבעונ|ללא|בלי|רגיל|קטנ|גדול|דק|עבה)/;
export function menuIssues(m: Menu): MenuIssue[] {
  const out: MenuIssue[] = [];
  // 1. פריטים לא פעילים – לא בשימוש בבוחר; השורות בהזמנות שמורות כטקסט, אז מחיקה לא משנה אותן
  const inactive = m.categories.reduce((n, c) => n + (c.active ? 0 : 1) + c.items.filter((i) => !i.active).length
    + c.items.filter((i) => i.active).reduce((t, i) => t + i.variations.filter((v) => !v.active).length, 0) + c.toppingKinds.filter((k) => !k.active).length, 0);
  if (inactive) out.push({ key: 'inactive', text: `${inactive} פריטים לא פעילים בתפריט`, fix: 'מחק אותם',
    apply: (x) => ({ categories: x.categories.filter((c) => c.active).map((c) => ({ ...c, items: c.items.filter((i) => i.active).map((i) => ({ ...i, variations: i.variations.filter((v) => v.active) })), toppingKinds: c.toppingKinds.filter((k) => k.active) })) }) });
  for (const c of m.categories.filter((x) => x.active)) {
    for (const i of c.items.filter((x) => x.active)) {
      const vars = itemSteps(c, i).variation ? i.variations.filter((v) => v.active) : [];
      // 2. שם וריאציה שחוזר על שם הסוג
      const rep = vars.filter((v) => !v.label && trimVariation(i.name, v.name) !== v.name.trim() && trimVariation(i.name, v.name));
      if (rep.length) out.push({ key: `rep-${i.id}`, text: `${c.name} › ${i.name}: בשורה ייכתב "${lineName(i, rep[0])}"`, fix: `קצר ל"${lineName(i, { name: trimVariation(i.name, rep[0].name) })}"`,
        apply: (x) => mapItems(x, c.id, (it) => (it.id !== i.id ? it : { ...it, variations: it.variations.map((v) => (rep.some((r) => r.id === v.id) ? { ...v, name: trimVariation(it.name, v.name) } : v)) })) });
      // 2ב. וריאציות שמתחילות באותה מילה כמו הסוג ("כריך פסטו גבינות" ב"כריך צמחוני") – בשורה: "כריך צמחוני כריך פסטו…".
      //     התיקון: הווריאציה בלי המילה, ו"שם בשורה" = המילה לסוג (ולסוגים האחים עם וריאציות שמתחילים בה) – "כריך פסטו גבינות", "כריך סלופי ג'ו"
      const head = words(i.name)[0];
      const lead = !i.label && words(i.name).length > 1 ? vars.filter((v) => !v.label && words(v.name).length > 1 && words(v.name)[0] === head) : [];
      if (lead.length && !rep.length) out.push({ key: `lead-${i.id}`, text: `${c.name} › ${i.name}: בשורה ייכתב "${lineName(i, lead[0])}"`, fix: `קצר ל"${head} ${words(lead[0].name).slice(1).join(' ')}"`,
        apply: (x) => mapItems(x, c.id, (it) => {
          if (it.id === i.id) return { ...it, label: head, variations: it.variations.map((v) => (lead.some((l) => l.id === v.id) ? { ...v, name: words(v.name).slice(1).join(' ') } : v)) };
          return !it.label && words(it.name)[0] === head && words(it.name).length > 1 && it.variations.some((v) => v.active) ? { ...it, label: head } : it;
        }) });
      // 3. וריאציות שהן שינוי (טבעונית / ללא…) – בלי "רגיל" אי אפשר להזמין את הסוג עצמו
      if (vars.length && !i.varOptional && !vars.some((v) => /^רגיל/.test(v.name.trim())) && vars.every((v) => MODIFIER.test(trimVariation(i.name, v.name)))) out.push({ key: `opt-${i.id}`, text: `${c.name} › ${i.name}: אי אפשר להזמין בלי לבחור ${vars.map((v) => `"${v.name}"`).join(' / ')}`, fix: 'אפשר גם רגיל',
        apply: (x) => mapItems(x, c.id, (it) => (it.id === i.id ? { ...it, varOptional: true } : it)) });
      // 4. וריאציה אחת בלבד – אין מה לבחור
      if (vars.length === 1 && !i.varOptional && !MODIFIER.test(trimVariation(i.name, vars[0].name))) out.push({ key: `one-${i.id}`, text: `${c.name} › ${i.name}: וריאציה אחת בלבד ("${vars[0].name}")`, fix: 'אפשר גם רגיל',
        apply: (x) => mapItems(x, c.id, (it) => (it.id === i.id ? { ...it, varOptional: true } : it)) });
    }
    // 5. סוג תוספת MIX בלי רשימת מיקסים ובלי הרכב קבוע – יבקש טקסט תוספות
    for (const k of c.toppingKinds.filter((x) => x.active && !x.composed && !kindChoices(x).length && /mix|מיקס/i.test(x.name))) out.push({ key: `mix-${k.id}`, text: `${c.name} › סוג תוספת "${k.name}" יבקש טקסט תוספות`, fix: 'סמן כהרכב קבוע',
      apply: (x) => ({ categories: x.categories.map((cc) => (cc.id !== c.id ? cc : { ...cc, toppingKinds: cc.toppingKinds.map((kk) => (kk.id === k.id ? { ...kk, composed: true } : kk)) })) }) });
    // 6. שתי מנות פעילות עם אותו שם בשורה – הסניף לא יבדיל ביניהן
    const names = new Map<string, string>();
    for (const i of c.items.filter((x) => x.active)) {
      const vars = itemSteps(c, i).variation ? i.variations.filter((v) => v.active) : [];
      const all = [...(vars.length && !i.varOptional ? [] : [lineName(i)]), ...vars.map((v) => lineName(i, v))];
      for (const n of all) {
        const prev = names.get(n);
        if (prev && prev !== i.id) out.push({ key: `dup-${c.id}-${n}`, text: `${c.name}: "${n}" מופיע פעמיים (בשני סוגים שונים)`, fix: '', apply: (x) => x });
        names.set(n, i.id);
      }
    }
  }
  return out;
}
