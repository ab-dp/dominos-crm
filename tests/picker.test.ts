/* שלב 12 – תפריט משותף, שם בשורה, שלבים לפי סוג, תמחור משפחה/חריג, חסר מול חינם, תמחור מחדש, המרה מהצעה.
   והכי חשוב: הזמנות והצעות ישנות (בלי השדות החדשים) מוצגות ונשמרות בדיוק כמו קודם */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_MENU, fixedCategory, itemKinds, itemSteps, lineName, normalize, searchMenu, type Menu, type MenuCategory } from '../src/data/menu';
import { OTHER, categoryOf, groupItems, itemsText, setMenuCategories, type OrderItem } from '../src/data/types';
import { sortLines, type QuoteLine } from '../src/data/quotes';
import { normalizeItem } from '../src/data/priceLists';
import { priceMissing, toSaved, type CatalogItem, type Line } from '../src/features/orders/ItemsBuilder';
import { lineSource, matchLine, menuRef, priceFor, quoteLineToMenu, quoteToOrderLine, repriceDiff } from '../src/features/orders/pricing';
import { LEGACY, SPARSE } from './fixtures/orders';

afterEach(() => setMenuCategories([]));

/* תפריט לבדיקה: כריכים עם משפחה ווריאציות ושם בשורה, ליד הפיצה עם מנה ישירה, רטבים ועוד (קטגוריה חדשה), פיצה עם MIX בהרכב קבוע */
const MENU: Menu = normalize({
  categories: [
    { ...DEFAULT_MENU.categories[0], items: [
      ...DEFAULT_MENU.categories[0].items,
      { id: 'mix-meat', name: 'משפחתית MIX בשרית', active: true, variations: [], fixed: 'פפרוני, סלמי, נקניקיות' },
      { id: 'kacho', name: "קצ'ו אה פפה", active: true, variations: [], kinds: ['with', 'without'] },
    ] },
    { id: 'sides', name: 'ליד הפיצה', active: true, steps: { variation: true, toppingKind: false, toppingText: false, split: false }, toppingKinds: [],
      items: [{ id: 'garlic', name: 'לחם שום', active: true, variations: [] }] },
    { id: 'sandwiches', name: 'כריכים', active: true, steps: { variation: true, toppingKind: false, toppingText: false, split: false }, toppingKinds: [],
      items: [{ id: 'meat-sw', name: 'כריך בשרי', label: 'כריך', active: true, variations: [
        { id: 'carni', name: 'קרניבור עם מוצרלה', active: true },
        { id: 'sloppy', name: "סלופי ג'ו", active: true, label: "כריך סלופי ג'ו" },
        { id: 'old', name: 'טונה', active: false },
      ] }] },
    { id: 'm-sauce', name: 'רטבים ועוד', active: true, steps: { variation: false, toppingKind: false, toppingText: false, split: false }, toppingKinds: [],
      items: [{ id: 'garlic-dip', name: 'רוטב שום', active: true, variations: [] }] },
  ],
});
const pizza = MENU.categories[0] as MenuCategory;
const sw = MENU.categories[2];
const swItem = sw.items[0];
const ci = (o: Partial<CatalogItem>): CatalogItem => ({ id: 'x', category: 'כריכים', name: '', active: true, custom: false, ...o });

describe('תפריט – קריאה בטוחה ושדות חדשים', () => {
  it('מסמך ישן נקרא בלי שדות חדשים', () => {
    const old = normalize({ categories: [{ id: 'pizza', name: 'פיצות', steps: { variation: true }, items: [{ id: 'a', name: 'אישית' }], toppingKinds: [] }] });
    expect(old.categories[0].items[0]).toEqual({ id: 'a', name: 'אישית', active: true, variations: [] });
  });
  it('שם בשורה, שלבים לסוג, סוגי תוספת והרכב קבוע נשמרים בקריאה', () => {
    expect(swItem.label).toBe('כריך');
    expect(sw.items[0].variations[1].label).toBe("כריך סלופי ג'ו");
    expect(pizza.items.find((i) => i.id === 'mix-meat')?.fixed).toBe('פפרוני, סלמי, נקניקיות');
    expect(pizza.items.find((i) => i.id === 'kacho')?.kinds).toEqual(['with', 'without']);
  });
  it('שם בשורה: וריאציה ← סוג + וריאציה ← כמו קודם', () => {
    expect(lineName(swItem, swItem.variations[0])).toBe('כריך קרניבור עם מוצרלה');
    expect(lineName(swItem, swItem.variations[1])).toBe("כריך סלופי ג'ו");
    expect(lineName({ name: 'משפחתית' })).toBe('משפחתית');
    expect(lineName({ name: 'שתייה גדולה' }, { name: 'קולה זירו' })).toBe('שתייה גדולה קולה זירו');
  });
  it('MIX בשרית – בלי סוג תוספת, טקסט וחלוקה; קצ\'ו – רק "עם תוספת" ו"ללא"', () => {
    const mix = pizza.items.find((i) => i.id === 'mix-meat')!;
    expect(itemSteps(pizza, mix)).toMatchObject({ toppingKind: false, toppingText: false, split: false });
    expect(itemKinds(pizza, mix)).toEqual([]);
    expect(itemKinds(pizza, pizza.items.find((i) => i.id === 'kacho')).map((k) => k.id)).toEqual(['with', 'without']);
    expect(itemKinds(pizza, pizza.items[0]).map((k) => k.id)).toEqual(['with', 'without', 'meat', 'mix']);
  });
  it('לחם שום – מנה ישירה: בלי וריאציות ובלי שלבים', () => {
    const g = MENU.categories[1].items[0];
    const st = itemSteps(MENU.categories[1], g);
    expect(st.toppingKind || st.toppingText || st.split).toBe(false);
    expect(g.variations).toEqual([]);
  });
  it('חיפוש מנה מוצא וריאציות מכל הקטגוריות, בלי מושבתות', () => {
    const hits = searchMenu(MENU, 'קרניבור');
    expect(hits.map((h) => h.name)).toEqual(['כריך קרניבור עם מוצרלה']);
    expect(hits[0]).toMatchObject({ catId: 'sandwiches', itemId: 'meat-sw', varId: 'carni' });
    expect(searchMenu(MENU, 'טונה')).toEqual([]);
    expect(searchMenu(MENU, 'רוטב').map((h) => h.path)).toEqual(['רטבים ועוד']);
    expect(searchMenu(MENU, 'כ')).toEqual([]); // אות אחת – לא מחפשים
  });
});

describe('קטגוריות מהתפריט – "רטבים ועוד" בהזמנה ובהצעה', () => {
  it('קטגוריה חדשה נשמרת בשמה; חמש הקבועות לפי מזהה', () => {
    expect(fixedCategory(MENU.categories[3])).toBe('רטבים ועוד');
    expect(fixedCategory({ id: 'pizza', name: 'פיצות טריות' })).toBe('פיצות');
  });
  it('בלי רישום – בדיוק כמו קודם ("אחר")', () => {
    expect(categoryOf({ group: 'רטבים ועוד' })).toBe(OTHER);
  });
  it('עם רישום – קטגוריה משלה, אחרי הקבועות ולפני "אחר"', () => {
    setMenuCategories(MENU.categories.map(fixedCategory));
    expect(categoryOf({ group: 'רטבים ועוד' })).toBe('רטבים ועוד');
    const items: OrderItem[] = [{ group: OTHER, name: 'מפיות', qty: 1, unitPrice: 0 }, { group: 'רטבים ועוד', name: 'רוטב שום', qty: 4, unitPrice: 0 }, { group: 'פיצות', name: 'משפחתית', qty: 2, unitPrice: 0 }];
    expect(groupItems(items).map((c) => c.category)).toEqual(['פיצות', 'רטבים ועוד', OTHER]);
    expect(itemsText(items)).toBe('פיצות (2): 2 משפחתית — ללא תוספת | רטבים ועוד (4): 4 רוטב שום | אחר (1): 1 מפיות'); // שורה חופשית – בלי "אחר · " כפול
  });
  it('רישום לא משנה הזמנות ישנות (כל הקבוצות הישנות)', () => {
    const before = [...LEGACY, ...SPARSE].map((o) => itemsText(o.items));
    setMenuCategories(MENU.categories.map(fixedCategory));
    expect([...LEGACY, ...SPARSE].map((o) => itemsText(o.items))).toEqual(before);
  });
  it('הצעה: קטגוריה חדשה אחרי הקבועות ולפני "אחר"', () => {
    const l = (category: string, name: string): QuoteLine => ({ category, name, qty: 1, unitPrice: 0 });
    expect(sortLines([l(OTHER, 'מפיות'), l('רטבים ועוד', 'רוטב'), l('משקאות', 'קולה')]).map((x) => x.name)).toEqual(['קולה', 'רוטב', 'מפיות']);
  });
  it('מחירון: שורה בקטגוריה חדשה לא "מנוחשת" לפיצות', () => {
    expect(normalizeItem({ id: 'r', category: 'רטבים ועוד', name: 'רוטב שום', active: true, menuId: 'garlic-dip' }).category).toBe('רטבים ועוד');
    // שורה ישנה בפורמט קבוצות – כמו קודם
    expect(normalizeItem({ id: 'o', category: '', group: 'משקאות', name: 'קולה', active: true }).category).toBe('משקאות');
  });
});

describe('מחירון – משפחה, חריג למנה ומקור המחיר', () => {
  const fam = ci({ id: 'f', name: 'כריך בשרי', menuId: 'meat-sw', unit: 30 });
  const ex = ci({ id: 'e', name: 'כריך קרניבור עם מוצרלה', menuId: 'meat-sw', menuVarId: 'carni', unit: 34 });
  it('מחיר משפחה חל על כל הווריאציות', () => {
    expect(priceFor([fam], sw, swItem, '', 'sloppy')).toMatchObject({ unit: 30, source: 'family', line: { id: 'f' } });
    expect(priceFor([fam], sw, swItem, '', 'carni')).toMatchObject({ unit: 30, source: 'family' });
  });
  it('חריג לווריאציה קודם למשפחה – ורק לה', () => {
    expect(priceFor([fam, ex], sw, swItem, '', 'carni')).toMatchObject({ unit: 34, source: 'variation', line: { id: 'e' } });
    expect(priceFor([fam, ex], sw, swItem, '', 'sloppy')).toMatchObject({ unit: 30, source: 'family' });
  });
  it('חריג בלי מחיר – אין מחיר (לא מחיר המשפחה; החלטה 30.11 – חייבים להזין להכל)', () => {
    const hit = priceFor([fam, { ...ex, unit: undefined }], sw, swItem, '', 'carni');
    expect(hit.unit).toBeUndefined();
    expect(hit.line?.id).toBe(ex.id);
    // וריאציה בלי שורת חריג – מחיר המשפחה כמו קודם
    expect(priceFor([fam], sw, swItem, '', 'carni')).toMatchObject({ unit: 30, source: 'family' });
  });
  it('מחיר ייחודי ללקוח מסומן "ללקוח"', () => {
    expect(priceFor([{ ...fam, custom: true }], sw, swItem, '', 'sloppy').source).toBe('customer');
  });
  it('שורה ישנה בלי קישור – לפי שם, מקור "מחירון"', () => {
    expect(priceFor([ci({ id: 'n', name: 'כריך בשרי', unit: 29 })], sw, swItem, '', 'carni')).toMatchObject({ unit: 29, source: 'list' });
  });
  it('שורה בהזמנה ← המקום בתפריט: לפי מזהה, ובשורה ישנה לפי שם', () => {
    expect(menuRef(MENU, { group: 'כריכים', name: 'משהו', menuId: 'meat-sw', menuVarId: 'sloppy' })?.varId).toBe('sloppy');
    expect(menuRef(MENU, { group: 'כריכים', name: 'כריך בשרי קרניבור עם מוצרלה', menuId: 'meat-sw' })?.varId).toBe('carni');
    expect(menuRef(MENU, { group: 'כריכים', name: 'כריך', menuId: 'gone' })).toBeUndefined();
  });
  it('מקור המחיר בשורה: חסר, ללא חיוב, ידני, משפחה, חריג', () => {
    const cat = [fam, ex];
    const base = { group: 'כריכים', name: 'x', menuId: 'meat-sw', qty: 1 };
    expect(lineSource(MENU, cat, { ...base, unitPrice: 0 })).toBe('missing');
    expect(lineSource(MENU, cat, { ...base, unitPrice: 0, free: true })).toBe('free');
    expect(lineSource(MENU, cat, { ...base, menuVarId: 'sloppy', unitPrice: 30 })).toBe('family');
    expect(lineSource(MENU, cat, { ...base, menuVarId: 'carni', unitPrice: 34 })).toBe('variation');
    expect(lineSource(MENU, cat, { ...base, menuVarId: 'carni', unitPrice: 40 })).toBe('manual');
    expect(lineSource(MENU, cat, { ...base, menuVarId: 'carni', unitPrice: 34, manual: true })).toBe('manual');
  });
  it('שורה ישנה עם itemId – המחיר מהשורה במחירון', () => {
    expect(matchLine(MENU, [fam], { group: 'כריכים', name: 'כריך', itemId: 'f' }).unit).toBe(30);
    expect(matchLine(MENU, [fam], { group: 'כריכים', name: 'כריך בשרי' }).unit).toBeUndefined(); // בהזמנה לא לפי שם
    expect(matchLine(MENU, [fam], { group: 'כריכים', name: 'כריך בשרי' }, true).unit).toBe(30);  // בהצעה – כן
  });
});

describe('חסר מחיר מול ללא חיוב', () => {
  it('שורה "ללא חיוב" לא נספרת כחסרה', () => {
    expect(priceMissing({ name: 'מפיות', qty: 2, unitPrice: 0 }, true)).toBe(true);
    expect(priceMissing({ name: 'מפיות', qty: 2, unitPrice: 0, free: true }, true)).toBe(false);
  });
  it('שמירה: free ו-menuVarId נשמרים רק כשיש להם ערך, בלי undefined', () => {
    const lines: Line[] = [
      { key: 'a', group: 'כריכים', name: ' כריך סלופי ג\'ו ', qty: 4, unitPrice: 0, free: true, menuId: 'meat-sw', menuVarId: 'sloppy', toppings: [] },
      { key: 'b', group: 'כריכים', name: 'כריך', qty: 6, unitPrice: 30, free: undefined, menuVarId: undefined, manualPrice: undefined },
    ];
    const saved = toSaved(lines);
    expect(saved).toEqual([
      { group: 'כריכים', name: "כריך סלופי ג'ו", qty: 4, unitPrice: 0, menuId: 'meat-sw', menuVarId: 'sloppy', free: true },
      { group: 'כריכים', name: 'כריך', qty: 6, unitPrice: 30 },
    ]);
    expect(JSON.stringify(saved)).not.toContain('undefined');
    saved.forEach((o) => Object.values(o).forEach((v) => expect(v).not.toBeUndefined()));
  });
  it('שורה ישנה נשמרת בדיוק כמו קודם', () => {
    const old = LEGACY.flatMap((o) => o.items);
    const again = toSaved(old.map((it, i) => ({ ...it, key: String(i) })));
    expect(again).toEqual(old.filter((it) => it.qty || it.unitPrice || it.name.trim()).map((it) => Object.fromEntries(Object.entries(it).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)))));
  });
});

describe('תמחור מחדש – רק באישור, ידניים בנפרד', () => {
  const cat = [ci({ id: 'f', name: 'כריך בשרי', menuId: 'meat-sw', unit: 32 })];
  const l = (key: string, o: Partial<OrderItem> & { manual?: boolean }) => ({ key, group: 'כריכים', name: 'כריך', menuId: 'meat-sw', qty: 1, unitPrice: 30, ...o });
  it('מחזיר את השינויים, מסמן ידניים, ומדלג על "ללא חיוב" ועל מה שלא השתנה', () => {
    const d = repriceDiff(MENU, cat, [l('a', {}), l('b', { manual: true, unitPrice: 25 }), l('c', { free: true, unitPrice: 0 }), l('d', { unitPrice: 32 })]);
    expect(d).toEqual([
      { key: 'a', name: 'כריך', from: 30, to: 32, manual: false, itemId: 'f' },
      { key: 'b', name: 'כריך', from: 25, to: 32, manual: true, itemId: 'f' },
    ]);
  });
  it('בלי מחיר במחירון החדש – המחיר הקיים נשאר (לא מתאפס)', () => {
    expect(repriceDiff(MENU, [], [l('a', {})])).toEqual([]);
  });
});

describe('הצעה ← הזמנה', () => {
  it('המנה, ההרכב והמחיר שאושר עוברים; מחיר שאושר נשמר כידני', () => {
    expect(quoteToOrderLine({ category: 'כריכים', name: 'כריך קרניבור עם מוצרלה', qty: 6, unitPrice: 34, itemId: 'e', menuId: 'meat-sw', menuVarId: 'carni' }))
      .toEqual({ group: 'כריכים', name: 'כריך קרניבור עם מוצרלה', qty: 6, unitPrice: 34, manualPrice: true, itemId: 'e', menuId: 'meat-sw', menuVarId: 'carni' });
    expect(quoteToOrderLine({ category: 'אחר', name: 'מפיות', qty: 50, unitPrice: 0, free: true })).toEqual({ group: 'אחר', name: 'מפיות', qty: 50, unitPrice: 0, free: true });
  });
  it('הצעה ישנה (בלי שדות חדשים) – כמו קודם', () => {
    expect(quoteToOrderLine({ category: 'פיצות', name: 'משפחתית ללא', qty: 10, unitPrice: 50, menuId: 'family', toppingKind: 'without' }))
      .toEqual({ group: 'פיצות', name: 'משפחתית ללא', qty: 10, unitPrice: 50, manualPrice: true, menuId: 'family', toppingKind: 'without' });
  });
});

import { planPages } from '../src/features/quotes/QuoteSheet';
describe('PDF הצעה – עמודים', () => {
  // דף 3000px, עמוד 1000px, שוליים 50. טבלה: כותרת 300–340, שורות כל 40px עד 2600, ואחריה סיכום
  const rows = Array.from({ length: 56 }, (_, i) => 380 + i * 40);
  const plan = planPages({ H: 3000, pageH: 1000, pad: 50, cuts: [340, ...rows, 2800, 3000], head: { top: 300, bottom: 340, tableBottom: 2620 } });
  it('חותך רק בסוף שורה, והעמודים מכסים את כל הדף', () => {
    expect(plan.pages[0][0]).toBe(0);
    expect(plan.pages[plan.pages.length - 1][1]).toBe(3000);
    plan.pages.slice(0, -1).forEach(([, to], i) => { expect([340, ...rows, 2800]).toContain(to); expect(plan.pages[i + 1][0]).toBe(to); });
  });
  it('עמוד המשך באמצע הטבלה – מקום לכותרת שחוזרת; אחרי הטבלה – רק שוליים', () => {
    expect(plan.inTable(plan.pages[1][0])).toBe(true);
    expect(plan.lead(plan.pages[1][0], false)).toBe(90);
    expect(plan.lead(2800, false)).toBe(50);
    expect(plan.lead(0, true)).toBe(0);
  });
  it('כל עמוד נכנס בגובה העמוד, כולל הכותרת שחוזרת', () => {
    plan.pages.forEach(([from, to], i) => expect(to - from + plan.lead(from, !i)).toBeLessThanOrEqual(1000));
  });
});

import { itemLabel } from '../src/data/types';
describe('פירוט לסניף – שורה חופשית', () => {
  it('"אחר" לא נכפל בשם; קבוצה ישנה אחרת נשארת כמו קודם', () => {
    expect(itemLabel({ group: OTHER, name: 'מפיות' })).toBe('מפיות');
    expect(itemsText([{ group: OTHER, name: 'מפיות', qty: 50 }])).toBe('50× מפיות');
    expect(itemLabel({ group: 'נלווים', name: 'סל תוספות' })).toBe('נלווים · סל תוספות');
    expect(itemsText([{ group: 'פיצות', name: 'משפחתית', qty: 2 }, { group: 'נלווים', name: 'סל', qty: 1 }])).toBe('פיצות (2): 2 משפחתית — ללא תוספת | אחר (1): 1 נלווים · סל');
  });
});

import { kindChoices, kindTakesText, menuIssues, trimVariation } from '../src/data/menu';
describe('בדיקת התפריט ותיקונים (שלב 12)', () => {
  const live: Menu = normalize({ categories: [
    { id: 'pizza', name: 'פיצות', active: true, steps: { variation: true, toppingKind: true, toppingText: true, split: true },
      toppingKinds: [{ id: 'without', name: 'ללא תוספת' }, { id: 'with', name: 'תוספת צמחונית' }, { id: 'mix', name: 'תוספת MIX בשרי' }],
      items: [
        { id: 'family', name: 'משפחתית', variations: [{ id: 'v1', name: 'טבעונית' }, { id: 'v2', name: 'ללא הקשה' }] },
        { id: 'cheesy', name: "צ'יזי קראסט", variations: [{ id: 'c1', name: 'קראסט מוצרלה' }, { id: 'c2', name: 'קראסט מוצרלה ופסטו' }] },
        { id: 'old', name: 'משפחתית MIX בשרית', active: false, variations: [] },
      ] },
    { id: 'sides', name: 'ליד הפיצה', active: true, steps: { variation: true }, toppingKinds: [],
      items: [{ id: 'sticks', name: 'אצבעות מוצרלה', variations: [{ id: 's1', name: 'אצבעות מוצרלה טבעוני' }, { id: 's2', name: 'טבעוני', active: false }] }] },
    { id: 'desserts', name: 'קינוחים', active: true, steps: { variation: true }, toppingKinds: [],
      items: [{ id: 'bites', name: 'סינמון בייטס', variations: [{ id: 'b1', name: 'רגיל' }, { id: 'b2', name: 'טבעוני' }] }] },
    { id: 'drinks', name: 'משקאות', active: true, steps: { variation: true }, toppingKinds: [],
      items: [{ id: 'can', name: 'שתייה פחית', variations: [{ id: 'd1', name: 'קוקה קולה' }, { id: 'd2', name: 'נביעות' }] }] },
  ] });
  it('שם וריאציה שחוזר על שם הסוג – מתקצר', () => {
    expect(trimVariation('אצבעות מוצרלה', 'אצבעות מוצרלה טבעוני')).toBe('טבעוני');
    expect(trimVariation("צ'יזי קראסט", 'קראסט מוצרלה ופסטו')).toBe('מוצרלה ופסטו');
    expect(trimVariation('שתייה פחית', 'קוקה קולה')).toBe('קוקה קולה');
  });
  it('מוצא: לא פעילים, שמות כפולים, "בלי רגיל", MIX שמבקש טקסט – ולא נוגע במשקאות ובסינמון', () => {
    const keys = menuIssues(live).map((x) => x.key);
    expect(keys).toContain('inactive');
    expect(keys).toContain('rep-cheesy');
    expect(keys).toContain('rep-sticks');
    expect(keys).toContain('opt-family');
    expect(keys).toContain('opt-sticks');
    expect(keys).toContain('mix-mix');
    expect(keys.some((k) => k.endsWith('-can') || k.endsWith('-bites'))).toBe(false);
  });
  it('"תקן הכל" – תפריט נקי, ובלי לשנות מזהים', () => {
    const fixed = menuIssues(live).filter((x) => x.fix).reduce((m, x) => x.apply(m), live);
    expect(menuIssues(fixed)).toEqual([]);
    const pz = fixed.categories[0];
    expect(pz.items.map((i) => i.id)).toEqual(['family', 'cheesy']);
    expect(pz.items[0].varOptional).toBe(true);
    expect(pz.items[1].variations.map((v) => lineName(pz.items[1], v))).toEqual(["צ'יזי קראסט מוצרלה", "צ'יזי קראסט מוצרלה ופסטו"]);
    expect(fixed.categories[1].items[0].variations).toEqual([{ id: 's1', name: 'טבעוני', active: true }]);
    expect(kindTakesText(pz, 'mix')).toBe(false);
    expect(kindTakesText(pz, 'with')).toBe(true);
    expect(kindTakesText(pz, 'without')).toBe(false);
  });
  it('השדות החדשים נשמרים בקריאה, ומסמך בלי אותם – בלי שדות ריקים', () => {
    const again = normalize({ categories: [{ ...live.categories[0], toppings: [' פטריות ', '', 'זיתים', 'פטריות'], items: [{ id: 'f', name: 'משפחתית', varOptional: true, variations: [] }], toppingKinds: [{ id: 'mix', name: 'MIX', composed: true }] }] });
    expect(again.categories[0].toppings).toEqual(['פטריות', 'זיתים']);
    expect(again.categories[0].items[0].varOptional).toBe(true);
    expect(again.categories[0].toppingKinds[0].composed).toBe(true);
    expect('toppings' in live.categories[1]).toBe(false);
  });
});
describe('בדיקת התפריט – כריכים', () => {
  it('"כריך צמחוני" › "כריך פסטו גבינות" → "כריך פסטו גבינות", ו"כריך בשרי" › "סלופי ג\'ו" → "כריך סלופי ג\'ו"', () => {
    const m: Menu = normalize({ categories: [{ id: 'sandwiches', name: 'כריכים', active: true, steps: { variation: true }, toppingKinds: [], items: [
      { id: 'veg', name: 'כריך צמחוני', variations: [{ id: 'a', name: 'כריך פסטו גבינות' }, { id: 'b', name: 'כריך יווני חזק' }] },
      { id: 'meat', name: 'כריך בשרי', variations: [{ id: 'c', name: "סלופי ג'ו" }] },
    ] }] });
    const fixed = menuIssues(m).filter((x) => x.fix).reduce((x, f) => f.apply(x), m);
    const [veg, meat] = fixed.categories[0].items;
    expect(veg.variations.map((v) => lineName(veg, v))).toEqual(['כריך פסטו גבינות', 'כריך יווני חזק']);
    expect(lineName(meat, meat.variations[0])).toBe("כריך סלופי ג'ו");
    expect(menuIssues(fixed)).toEqual([]);
  });
});
describe('סוג תוספת עם רשימת בחירה (MIX)', () => {
  const m: Menu = normalize({ categories: [{ id: 'pizza', name: 'פיצות', active: true, steps: { variation: true, toppingKind: true, toppingText: true, split: true }, items: [{ id: 'family', name: 'משפחתית', variations: [] }],
    toppingKinds: [
      { id: 'with', name: 'תוספת צמחונית' },
      { id: 'mix', name: 'תוספת MIX בשרי', composed: true, choices: [' קרניבור MIX ', 'בקרנה  MIX', '', 'קרניבור MIX', 7] },
      { id: 'mveg', name: 'תוספת MIX צמחוני', choices: ["קאצ'ו-א-פפה MIX", "צ'יזי MIX", 'גריק MIX', 'MIX ישראלי', "ווג'י MIX"] },
    ] }] });
  const pz = m.categories[0];
  it('הרשימה נקראת נקייה: בלי רווחים כפולים, ריקים, כפולים ומה שאינו טקסט', () => {
    expect(pz.toppingKinds[1].choices).toEqual(['קרניבור MIX', 'בקרנה MIX']);
    expect(pz.toppingKinds[2].choices).toHaveLength(5);
    expect('choices' in pz.toppingKinds[0]).toBe(false);
  });
  it('סוג עם רשימה – בלי טקסט תוספות (ולכן בלי חלוקה), גם כשמסומן הרכב קבוע', () => {
    expect(kindTakesText(pz, 'mix')).toBe(false);
    expect(kindTakesText(pz, 'mveg')).toBe(false);
    expect(kindTakesText(pz, 'with')).toBe(true);
    expect(kindChoices({ choices: ['', ' א ', 'א'] })).toEqual(['א']);
  });
  it('בדיקת התפריט לא מבקשת "הרכב קבוע" ל-MIX עם רשימה', () => {
    expect(menuIssues(m).map((x) => x.key).filter((k) => k.startsWith('mix-'))).toEqual([]);
  });
  it('תפריט ישן (בלי רשימות) נקרא בדיוק כמו קודם', () => {
    expect(normalize({ categories: [{ ...pz, toppingKinds: [{ id: 'mix', name: 'MIX', composed: true }] }] }).categories[0].toppingKinds[0]).toEqual({ id: 'mix', name: 'MIX', active: true, composed: true });
  });
});
describe('הצעה ← הזמנה: פיצה עם סוג תוספת / מיקס', () => {
  const m: Menu = normalize({ categories: [{ id: 'pizza', name: 'פיצות', active: true, steps: { variation: true, toppingKind: true, toppingText: true, split: true },
    items: [{ id: 'family', name: 'משפחתית', varOptional: true, variations: [{ id: 'vg', name: 'טבעונית' }] }],
    toppingKinds: [
      { id: 'without', name: 'ללא תוספת' }, { id: 'with', name: 'תוספת צמחונית' }, { id: 'fixed', name: 'תוספת קבועה', composed: true },
      { id: 'mix', name: 'תוספת MIX בשרי', choices: ['קרניבור MIX', 'בקרנה MIX'] },
    ] }] });
  const q = (name: string, toppingKind: string, menuVarId?: string): QuoteLine => ({ category: 'פיצות', name, qty: 5, unitPrice: 60, menuId: 'family', toppingKind, ...(menuVarId ? { menuVarId } : {}) });
  const conv = (l: QuoteLine) => quoteLineToMenu(quoteToOrderLine(l), m);
  it('מיקס: השם חוזר ל"משפחתית" והמיקס עובר לתוספות – לסניף "משפחתית — בקרנה MIX"', () => {
    const o = conv(q('משפחתית בקרנה MIX', 'mix'));
    expect([o.name, o.toppings, o.noTops]).toEqual(['משפחתית', ['בקרנה MIX'], undefined]);
    expect(itemsText([o])).toBe('פיצות (5): 5 משפחתית — בקרנה MIX');
  });
  it('תוספות שצריך לכתוב: לא "ללא תוספת" – שם הסוג, וחסר עד שישלימו', () => {
    const o = conv(q('משפחתית טבעונית תוספת צמחונית', 'with', 'vg'));
    expect([o.name, o.toppings, o.noTops]).toEqual(['משפחתית טבעונית', ['תוספת צמחונית'], true]);
    expect(itemsText([o])).not.toContain('ללא תוספת');
  });
  it('"ללא תוספת" – בלי תוספות; הרכב קבוע – שם הסוג', () => {
    expect(conv(q('משפחתית ללא תוספת', 'without'))).toMatchObject({ name: 'משפחתית' });
    expect(conv(q('משפחתית ללא תוספת', 'without')).toppings).toBeUndefined();
    expect(conv(q('משפחתית תוספת קבועה', 'fixed'))).toMatchObject({ name: 'משפחתית', toppings: ['תוספת קבועה'] });
  });
  it('שם שנערך ידנית, שורה בלי סוג תוספת והצעה ישנה – בלי שינוי', () => {
    expect(conv(q('פיצה מיוחדת ללקוח', 'with')).name).toBe('פיצה מיוחדת ללקוח');
    const old: QuoteLine = { category: 'פיצות', name: 'פיצה משפחתית עם תוספת', qty: 12, unitPrice: 60, itemId: 'p2' };
    expect(conv(old)).toEqual(quoteToOrderLine(old));
  });
  it('הדגלים הזמניים לא נשמרים בהזמנה', () => {
    const saved = toSaved([{ ...conv(q('משפחתית תוספת צמחונית', 'with')), key: 'k', fromQuote: true }]);
    expect('noTops' in saved[0] || 'fromQuote' in saved[0]).toBe(false);
  });
});
describe('סוגי תוספת לווריאציה (טבעונית – בלי בשרי)', () => {
  const m: Menu = normalize({ categories: [{ id: 'pizza', name: 'פיצות', active: true, steps: { variation: true, toppingKind: true, toppingText: true, split: true },
    toppingKinds: [{ id: 'without', name: 'ללא תוספת' }, { id: 'with', name: 'תוספת צמחונית' }, { id: 'meat', name: 'תוספת בשרית' }, { id: 'mix', name: 'MIX בשרי', choices: ['קרניבור MIX'] }, { id: 'mveg', name: 'MIX צמחוני', choices: ['גריק MIX'] }],
    items: [
      { id: 'family', name: 'משפחתית', varOptional: true, variations: [{ id: 'vg', name: 'טבעונית', kinds: ['without', 'with', 'mveg', 'with', 3] }, { id: 'nc', name: 'ללא הקשה' }] },
      { id: 'personal', name: 'אישית', kinds: ['without', 'with'], variations: [{ id: 'pv', name: 'טבעונית', kinds: ['without', 'mveg'] }] },
    ] }] });
  const pz = m.categories[0]; const [fam, per] = pz.items;
  it('נקרא נקי; וריאציה בלי רשימה – בלי השדה', () => {
    expect(fam.variations[0].kinds).toEqual(['without', 'with', 'mveg']);
    expect('kinds' in fam.variations[1]).toBe(false);
  });
  it('טבעונית – רק הסוגים שסומנו; רגיל ו"ללא הקשה" – כל סוגי הסוג', () => {
    expect(itemKinds(pz, fam, 'vg').map((k) => k.id)).toEqual(['without', 'with', 'mveg']);
    expect(itemKinds(pz, fam, '').map((k) => k.id)).toEqual(['without', 'with', 'meat', 'mix', 'mveg']);
    expect(itemKinds(pz, fam, 'nc')).toHaveLength(5);
  });
  it('בתוך הזמינים לסוג בלבד; כשאין חיתוך – כמו הסוג (לא בוחר ריק)', () => {
    expect(itemKinds(pz, per, 'pv').map((k) => k.id)).toEqual(['without']);
    const off: Menu = normalize({ categories: [{ ...pz, items: [{ ...fam, variations: [{ id: 'vg', name: 'טבעונית', kinds: ['mveg'] }] }], toppingKinds: pz.toppingKinds.map((k) => (k.id === 'mveg' ? { ...k, active: false } : k)) }] });
    expect(itemKinds(off.categories[0], off.categories[0].items[0], 'vg')).toHaveLength(4);
  });
});
import { priceOf as priceOfRow } from '../src/data/priceLists';
import { baseListId } from '../src/data/basePriceList';
describe('מחירון לפי התפריט – חייבים להזין להכל (החלטה 30.11)', () => {
  const linked = { price: 60, pickupPrice: 55, menuId: 'family', kindPrices: { without: { price: 48 }, meat: { price: 70, pickupPrice: 66 } } };
  it('שורה מקושרת: לכל סוג המחיר שלו; סוג בלי מחיר – אין מחיר', () => {
    expect(priceOfRow(linked, 'delivery', 'with')).toBe(60);
    expect(priceOfRow(linked, 'delivery', 'without')).toBe(48);
    expect(priceOfRow(linked, 'delivery', 'mix')).toBeUndefined();
    expect(priceOfRow(linked, 'pickup', 'mix')).toBeUndefined();
  });
  it('איסוף ריק = כמו משלוח של אותו סוג', () => {
    expect(priceOfRow(linked, 'pickup', 'without')).toBe(48);
    expect(priceOfRow(linked, 'pickup', 'meat')).toBe(66);
    expect(priceOfRow(linked, 'pickup', 'with')).toBe(55);
  });
  it('שורה ישנה לא מקושרת – כמו קודם: סוג בלי מחיר מקבל את מחיר השורה', () => {
    const { menuId: _m, ...old } = linked;
    expect(priceOfRow(old, 'delivery', 'mix')).toBe(60);
    expect(priceOfRow(old, 'pickup', 'mix')).toBe(55);
  });
  it('מחירון בסיס – רק כשהמחירון קיים ופעיל', () => {
    const lists = [{ id: 'a', active: true }, { id: 'b', active: false }];
    expect(baseListId(lists, 'a')).toBe('a');
    expect(baseListId(lists, 'b')).toBe('');
    expect(baseListId(lists, 'gone')).toBe('');
    expect(baseListId(lists, '')).toBe('');
  });
});
