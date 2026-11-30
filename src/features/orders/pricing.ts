/* תמחור שורה מהתפריט – משותף לבוחר, להזמנה, להצעה ולמחירון (שלב 12).
   סדר העדיפות: חריג לווריאציה (menuVarId) ← מחיר המשפחה / כלל לפיצה (menuId + סוג תוספת) ← התאמה ישנה לפי שם.
   מחיר ייחודי ללקוח כבר בתוך הקטלוג (buildCatalog) ולכן חל על השורה שנמצאה – והמקור מסומן "ללקוח". */
import { fixedCategory, kindChoices, lineName, type Menu, type MenuCategory, type MenuItem } from '../../data/menu';
import { suggestMenuLink } from '../../data/priceLists';
import { splitPart, type OrderItem } from '../../data/types';
import type { QuoteLine } from '../../data/quotes';
import type { CatalogItem } from './ItemsBuilder';

export type PriceSourceKind = 'variation' | 'family' | 'customer' | 'list';
export type PriceHit = { line?: CatalogItem; unit?: number; source?: PriceSourceKind };
export const SOURCE_LABEL: Record<PriceSourceKind | 'manual' | 'missing' | 'free' | 'quote', string> = {
  variation: 'חריג למנה', family: 'מחיר משפחה', customer: 'מחיר ללקוח', list: 'מחירון', manual: 'מחיר ידני', missing: 'חסר מחיר', free: 'ללא חיוב', quote: 'מההצעה',
};

/* מחיר השורה במחירון לסוג התוספת: "עם תוספת" / בלי סוג = מחיר השורה; סוג אחר – מחיר לסוג (ייחודי ללקוח, אחרת המחירון),
   ואם אין – מחיר המחירון של השורה (לא המחיר הייחודי של "עם תוספת"; החלטה 27.11) */
const kindUnit = (row: CatalogItem, kindId: string) => (kindId && kindId !== 'with' ? row.kindUnits?.[kindId] ?? (row.menuId ? undefined : row.listUnit ?? row.unit) : row.unit);
/* שורה מקושרת לתפריט: סוג תוספת בלי מחיר משלו = אין מחיר (החלטה 30.11 – "חייבים להזין להכל"). שורה ישנה לא מקושרת – כמו קודם */
/* "מחיר משפחה" – רק כשהשורה חלה על סוג שיש לו וריאציות; מנה ישירה (לחם שום, MIX) – "מחירון" */
const sourceOf = (row: CatalogItem, exact: boolean, family = false): PriceSourceKind => (row.custom ? 'customer' : exact ? 'variation' : row.menuId && family ? 'family' : 'list');

/* השורה במחירון שמתאימה לסוג (ולוריאציה ולסוג התוספת) */
export function priceFor(catalog: CatalogItem[], cat: MenuCategory, item: MenuItem, kindId: string, varId = ''): PriceHit {
  const inCat = catalog.filter((c) => c.category === fixedCategory(cat));
  // 1. חריג לווריאציה: כשיש שורת חריג – רק היא קובעת. סוג תוספת שלא הוזן בה = אין מחיר, לא מחיר המשפחה (החלטה 30.11)
  if (varId) {
    const ex = inCat.find((c) => c.menuId === item.id && c.menuVarId === varId);
    if (ex) { const unit = kindUnit(ex, kindId); return unit ? { line: ex, unit, source: sourceOf(ex, true) } : { line: ex }; }
  }
  // 2. משפחה: שורות מקושרות לסוג (בלי חריגים), ואם אין – לפי שם
  const fam = inCat.filter((c) => !c.menuVarId);
  const linked = fam.filter((c) => c.menuId === item.id);
  let byName = linked.length ? linked : fam.filter((c) => !c.menuId && suggestMenuLink(c.name, cat.items) === item.id);
  // מחירון ישן: שורה לכל וריאציה של אותו סוג – לפי שם הווריאציה בשורה
  const varNames = item.variations.map((v) => ({ id: v.id, name: v.name.trim() })).filter((v) => v.name);
  if (varNames.length) {
    const vn = varNames.find((v) => v.id === varId)?.name;
    const withV = vn ? byName.filter((c) => c.name.includes(vn)) : [];
    const plainRows = byName.filter((c) => !varNames.some((v) => c.name.includes(v.name)));
    byName = withV.length ? withV : plainRows.length ? plainRows : byName;
  }
  if (!byName.length) return {};
  const kind = cat.toppingKinds.find((k) => k.id === kindId);
  const kindNames = cat.toppingKinds.map((k) => k.name.trim()).filter(Boolean);
  // מחירון ישן עם שורה לכל סוג תוספת ("משפחתיות – ללא") – השורה ששמה כולל את הסוג
  const named = kind ? byName.find((c) => c.name.includes(kind.name.trim())) : undefined;
  const fam2 = item.variations.some((v) => v.active);
  if (named) return { line: named, unit: named.unit, source: sourceOf(named, false, fam2) };
  const withName = cat.toppingKinds.find((k) => k.id === 'with')?.name.trim();
  const plain = byName.find((c) => !kindNames.some((n) => c.name.includes(n))) ?? (withName ? byName.find((c) => c.name.includes(withName)) : undefined) ?? byName[0];
  return { line: plain, unit: kindUnit(plain, kindId), source: sourceOf(plain, false, fam2) };
}

/* מה שהסניף רואה בשורה: התוספות שהוקלדו. סוג תוספת עם הרכב קבוע (MIX) – שם הסוג. "ללא" – כלום.
   סוג התוספת עצמו (צמחונית / בשרית…) הוא רמת מחיר ונשמר ב-toppingKind – לא נכתב לסניף (שלב 12) */
export function pickedToppings(kindName: string, kindId: string, text: string, composed = false): string[] {
  if (!kindId || kindId === 'without') return [];
  if (composed) return [kindName];
  return splitPart(text);
}
/* שם השורה בהצעת מחיר: השם וסוג התוספת */
export const quoteName = (name: string, kindName?: string) => [name, kindName?.trim()].filter(Boolean).join(' ');

/* השורה ← המקום שלה בתפריט: הקטגוריה, הסוג והווריאציה (לפי מזהה; בשורה ישנה בלי menuVarId – לפי השם) */
export type MenuRef = { cat: MenuCategory; item: MenuItem; varId: string };
type LineKeys = { group?: string; name: string; menuId?: string; menuVarId?: string; toppingKind?: string; itemId?: string };
export function menuRef(menu: Menu, l: LineKeys): MenuRef | undefined {
  if (!l.menuId) return undefined;
  const cat = menu.categories.find((c) => fixedCategory(c) === l.group && c.items.some((i) => i.id === l.menuId))
    ?? menu.categories.find((c) => c.items.some((i) => i.id === l.menuId));
  const item = cat?.items.find((i) => i.id === l.menuId);
  if (!cat || !item) return undefined;
  const byId = l.menuVarId && item.variations.some((v) => v.id === l.menuVarId) ? l.menuVarId : '';
  const byName = byId ? undefined : [...item.variations].filter((v) => v.name.trim() && l.name.includes(v.name.trim())).sort((a, b) => b.name.length - a.name.length)[0];
  return { cat, item, varId: byId || byName?.id || '' };
}

/* המחיר שהמחירון נותן היום לשורה קיימת: שורה מהבוחר – לפי התפריט; שורה ישנה – לפי itemId (ובהצעה גם לפי שם) */
const normName = (s: string) => s.replace(/["'׳״\s\-–]/g, '').replace(/(ות|ים|ה|ת)$/, '');
export function matchLine(menu: Menu, catalog: CatalogItem[], l: LineKeys, byName = false): PriceHit {
  const ref = menuRef(menu, l);
  if (ref) return priceFor(catalog, ref.cat, ref.item, l.toppingKind ?? '', ref.varId);
  const row = (l.itemId ? catalog.find((x) => x.id === l.itemId) : undefined)
    ?? (byName && l.name.trim() ? catalog.find((x) => x.category === l.group && normName(x.name) === normName(l.name)) : undefined);
  if (!row) return {};
  const unit = kindUnit(row, l.toppingKind ?? '');
  return { line: row, unit, source: sourceOf(row, false) };
}

/* מקור המחיר שמוצג ליד השורה */
export type PricedLine = LineKeys & { unitPrice: number; qty: number; free?: boolean; manual?: boolean };
export function lineSource(menu: Menu, catalog: CatalogItem[], l: PricedLine, byName = false): keyof typeof SOURCE_LABEL {
  if (l.free) return 'free';
  if (!(l.unitPrice > 0)) return 'missing';
  if (l.manual) return 'manual';
  const hit = matchLine(menu, catalog, l, byName);
  return hit.unit && hit.unit === l.unitPrice && hit.source ? hit.source : 'manual';
}

/* החלפת מחירון / משלוח-איסוף / לקוח: אילו מחירים ישתנו. ידניים – רק כשמבקשים במפורש. "ללא חיוב" לא משתנה */
export type PriceChange = { key: string; name: string; from: number; to: number; manual: boolean; itemId?: string };
export function repriceDiff(menu: Menu, catalog: CatalogItem[], lines: (PricedLine & { key: string })[], byName = false): PriceChange[] {
  return lines.flatMap((l) => {
    if (l.free || !l.name.trim()) return [];
    const hit = matchLine(menu, catalog, l, byName);
    if (!hit.unit || hit.unit === l.unitPrice) return [];
    return [{ key: l.key, name: l.name.trim(), from: l.unitPrice, to: hit.unit, manual: !!l.manual, itemId: hit.line?.id }];
  });
}

/* הצעה ← הזמנה: המנה, ההרכב והמחיר שאושרו בהצעה עוברים כמו שהם. מחיר שאושר נשמר כידני – כך מעבר משלוח/איסוף
   או החלפת מחירון בהזמנה לא משנים אותו בשקט */
/* שורת פיצה מהצעה ← שורת הזמנה. בהצעה סוג התוספת / המיקס בתוך השם ("משפחתית MIX ישראלי", "משפחתית תוספת צמחונית") ואין תוספות,
   ובהזמנה הסניף צריך לדעת מה לשים: השם חוזר להיות שם המנה, מיקס עובר לתוספות, הרכב קבוע – שם הסוג, "ללא" – בלי תוספות.
   סוג שצריך לכתוב לו תוספות (או מיקס שלא זוהה): שם הסוג במקום התוספות (כדי שלא ייכתב "ללא תוספת") ו-noTops – חסר עד שישלימו.
   שורה בלי סוג תוספת, עם תוספות, או שהשם שלה לא מתחיל בשם המנה (נערך ידנית) – כמו שהיא */
export function quoteLineToMenu<T extends OrderItem>(l: T, menu: Menu): T & { noTops?: boolean } {
  if (!l.toppingKind || l.toppings?.length || l.parts?.length) return l;
  const ref = menuRef(menu, l);
  const kind = ref?.cat.toppingKinds.find((k) => k.id === l.toppingKind);
  if (!ref || !kind) return l;
  const base = lineName(ref.item, ref.item.variations.find((v) => v.id === ref.varId));
  const name = l.name.trim();
  if (name !== base && !name.startsWith(`${base} `)) return l;
  const rest = name.slice(base.length).trim();
  const ch = kindChoices(kind);
  if (ch.length) return ch.includes(rest) ? { ...l, name: base, toppings: [rest] } : { ...l, name: base, toppings: [kind.name], noTops: true };
  if (kind.id === 'without') return { ...l, name: base };
  if (kind.composed) return { ...l, name: base, toppings: [kind.name] };
  return { ...l, name: base, toppings: [kind.name], noTops: true };
}
export const quoteToOrderLine = (l: QuoteLine): OrderItem => ({
  group: l.category, name: l.name, qty: l.qty, unitPrice: l.unitPrice,
  ...(l.unitPrice ? { manualPrice: true } : {}), ...(l.itemId ? { itemId: l.itemId } : {}), ...(l.menuId ? { menuId: l.menuId } : {}),
  ...(l.menuVarId ? { menuVarId: l.menuVarId } : {}), ...(l.toppingKind ? { toppingKind: l.toppingKind } : {}), ...(l.free ? { free: true } : {}),
});
