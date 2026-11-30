/* יצירת הזמנה (אפיון 4.3, 4.4, 4.6, 6.4) – חלון אחד, שתי דרכים:
   הזמנה – ללקוח קיים: כל הפרטים בעמוד אחד. בחירת לקוח טוענת את הקבוע אצלו (תשלום, הקפה, כתובת, איש קשר).
   לקוח חדש – מקים לקוח והזמנה באותה שמירה.
   פרט חובה שחסר לא חוסם: ההזמנה נשמרת ומסומנת כחסרה (צהוב; כתום כשהיא היום או מחר) עד שמשלימים. Ctrl+Enter שומר. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveError } from '../../lib/saveError';
import * as Dialog from '@radix-ui/react-dialog';
import * as Popover from '@radix-ui/react-popover';
import { motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown, CircleAlert, ClipboardList, UserPlus, X } from 'lucide-react';
import { usePanel } from '../../app/PanelContext';
import { useAuth } from '../../auth/AuthContext';
import { useBranches, useClusters } from '../../data/branches';
import { EMPTY_CUSTOMER, newId, primaryContact, updateCustomer, useCustomers, type Customer } from '../../data/customers';
import { useLists } from '../../data/lists';
import { createOrder, findDuplicate, type NewOrderInput } from '../../data/orders';
import { DELIVERY_CAT, usePriceLists } from '../../data/priceLists';
import { baseListId, useBasePriceListId } from '../../data/basePriceList';
import { useStore, type NewOrderMode, type NewOrderRequest } from '../../data/store';
import { QuoteOrderedError, isExpired as quoteExpired, quoteOrderedAs, setQuoteStatus } from '../../data/quotes';
import { METHOD_LABEL, OTHER, PIZZA, categoryOf, splitPart, toppingText, type Order } from '../../data/types';
import { useMenu } from '../../data/menu';
import { editPatch } from './editPatch';
import { MenuPicker, type FeeOption, type PickerLoad } from './MenuPicker';
import { PickedList, type PickedRow } from './PickedList';
import { RepriceDialog } from './RepriceDialog';
import { lineSource, matchLine, quoteLineToMenu, quoteToOrderLine, repriceDiff, type PriceChange } from './pricing';
import { useFlag } from '../../data/flags';
import { Button, RadioSeg } from '../../design/components';
import { useToast } from '../../design/Toast';
import { Ltr, addDays, fmtDate, fmtMoney, fmtPhone, roundMoney, toISODate, weekday, parseMoney as money } from '../../lib/format';
import { cleanPhone, isSimilar, phoneError, CARD_RE } from '../../lib/names';
import { cleanTaxId, taxIdError } from '../../lib/taxid';
import { BranchPicker, type BranchChoice } from '../branches/BranchPicker';
import { ItemsBuilder, PriceSource, isBlank, lineProblem, lineText, priceMissing, pricesUsed, toSaved, useCatalog, useRepriceOnDelivery, type Line } from './ItemsBuilder';
import { uploadOrderDoc } from '../../data/orderDocs';
import { FileDrop } from './OrderDocs';
import { keepOpenOnToast } from '../../app/ErrorBoundary';
import '../customers/CustomerForm.css';
import './NewOrder.css';

const MODES: [NewOrderMode, string, ReactNode][] = [
  ['full', 'הזמנה', <ClipboardList size={16} key="f" />],
  ['newCustomer', 'לקוח חדש', <UserPlus size={16} key="n" />],
];
const MISS = 'חסר – אפשר להשלים אחר כך';
const MISS_LABEL: Record<string, string> = {
  ncContact: 'איש קשר', contactName: 'איש קשר', ncPhone: 'טלפון', contactPhone: 'טלפון', time: 'שעה', branch: 'סניף',
  channel: 'ערוץ', methodNote: 'פירוט אמצעי התשלום', address: 'כתובת', final: 'סכום', amount: 'סכום', account: 'טלפון הקפה', ncAccount: 'טלפון הקפה', contents: 'פריטים', detail: 'תיאור פריט', po: 'תעודת רכש', prices: 'מחיר', tops: 'תוספות',
};


export function NewOrderDialog() {
  const { newOrder, closeNewOrder } = useStore();
  if (!newOrder) return null;
  return <NewOrderForm key={JSON.stringify(newOrder)} initial={newOrder} onClose={closeNewOrder} />;
}

function NewOrderForm({ initial, onClose }: { initial: NewOrderRequest; onClose: () => void }) {
  const toast = useToast();
  const panel = usePanel();
  const reduce = useReducedMotion();
  const { profile } = useAuth();
  const { orders, now, thresholds, requestChange } = useStore();
  // הבוחר המדורג (מאחורי מתג) – ובלי הצעות מהיסטוריה
  const picker = useFlag('picker');
  const [, setPickCat] = useState('פיצות');
  const { items: customers } = useCustomers();
  const { items: branches } = useBranches();
  const { items: clusters } = useClusters();
  const { items: priceLists } = usePriceLists();
  const { lists } = useLists();

  // בסגירה הפוקוס חוזר לכפתור שפתח את הטופס (אלא אם נפתח חלון אחר, למשל תיק ההזמנה שנשמרה)
  const opener = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => () => {
    const el = opener.current;
    setTimeout(() => { if (el?.isConnected && !document.querySelector('[role="dialog"]')) el.focus(); }, 30);
  }, []);

  const today = toISODate(now);
  const tomorrow = toISODate(addDays(now, 1));
  /* מהצעת מחיר: הלקוח, המועד, המשלוח והשורות (כמות ומחיר) עוברים לטופס. נשאר לפרט סוגים ותוספות */
  const fq = initial.fromQuote;
  /* עריכת הזמנה קיימת: אותו טופס, עם כל הערכים מתמונת המצב ברגע הפתיחה (eo). נשלחים רק השדות ששונו (editPatch) */
  const eo: Order | undefined = initial.editOf;
  // לקוח שהוחלף בעריכה – רק אז נטענים הפרטים הקבועים שלו (בפתיחה לא דורסים את מה ששמור בהזמנה)
  const customerChanged = useRef(false);
  /* מזהה הלקוח שהפרטים מההצעה שייכים אליו. לא מתאפס בהרצה חוזרת של אותו לקוח (StrictMode), רק כשמחליפים לקוח */
  const prefill = useRef<string | null>(fq?.customerId || null);

  const [mode, setMode] = useState<NewOrderMode>(initial.customerName || initial.mode === 'newCustomer' || (fq && !fq.customerId) ? 'newCustomer' : 'full');
  const [customerId, setCustomerId] = useState(eo?.customerId ?? initial.customerId ?? fq?.customerId ?? '');
  const [nc, setNc] = useState({ name: initial.customerName ?? fq?.customer.name ?? '', type: 'occasional' as Customer['type'], taxId: fq?.customer.taxId ?? '', contactName: fq?.customer.contact ?? '', contactPhone: fq?.customer.phone ? fmtPhone(fq.customer.phone) : '', paymentMethod: 'credit', accountPhone: '' });
  const [date, setDate] = useState(eo?.date ?? initial.date ?? (fq?.date && fq.date >= today ? fq.date : today));
  const [time, setTime] = useState(eo?.time ?? fq?.time ?? '');
  const [branch, setBranch] = useState<BranchChoice | null>(eo?.branchId ? { branchId: eo.branchId, clusterId: '' } : null);
  const [delivery, setDelivery] = useState<'delivery' | 'pickup'>(eo?.delivery ?? fq?.delivery ?? 'delivery');
  const [addressId, setAddressId] = useState('');
  const [address, setAddress] = useState(eo?.address ?? fq?.address ?? '');
  const [contactId, setContactId] = useState('');
  const [contact, setContact] = useState(eo ? { name: eo.contactName ?? '', phone: eo.contactPhone ? fmtPhone(eo.contactPhone) : '' } : { name: fq?.customerId ? fq.customer.contact : '', phone: fq?.customerId && fq.customer.phone ? fmtPhone(fq.customer.phone) : '' });
  const [fee, setFee] = useState(eo ? (eo.deliveryFee ? String(eo.deliveryFee) : '') : fq?.fee?.price ? String(fq.fee.price) : '');
  /* סכום לחיוב שהוקלד ידנית. בעריכה: סכום קיים ששונה מסכום הפריטים (או בלי פריטים) נשאר כמו שהוא – פתיחת הטופס לא משנה אותו */
  const [override, setOverride] = useState<string | null>(() => {
    if (!eo) return null;
    const sum = roundMoney(eo.items.reduce((t, l) => t + l.qty * l.unitPrice, 0) + (eo.delivery === 'delivery' ? eo.deliveryFee ?? 0 : 0));
    if (!(eo.amount > 0)) return null;
    return !eo.items.length || eo.calcAmount !== undefined || Math.abs(sum - eo.amount) > 0.004 ? String(eo.amount) : null;
  });
  const [poFile, setPoFile] = useState<File | null>(null);
  const [lines, setLines] = useState<Line[]>(() => (eo ? eo.items.map((it) => ({ ...it, key: newId() }))
    // מהצעה: המחירים שאושרו בהצעה נשארים (ידניים), וזיהוי המנה עובר כמו שהוא
    : (fq?.lines ?? []).map((l) => ({ ...quoteToOrderLine(l), key: newId(), ...(l.unitPrice > 0 ? { fromQuote: true } : {}) }))));
  // הזמנה בתאריך שעבר – לתיעוד בלבד: נשמרת ישר כסגורה, לפי התוצאה
  const [outcome, setOutcome] = useState<'' | 'delivered' | 'late' | 'partial' | 'cancelled'>('');
  const [lateMin, setLateMin] = useState('');
  const [pastQ, setPastQ] = useState('');
  const [pastReason, setPastReason] = useState('');
  const [channelId, setChannelId] = useState(eo?.channelId ?? '');
  const [callRef, setCallRef] = useState(eo?.callRef ?? '');
  const [method, setMethod] = useState(eo?.method ?? '');
  const [methodNote, setMethodNote] = useState(eo?.methodNote ?? ''); // באמצעי תשלום "אחר": מה האמצעי בפועל
  const [accountPhone, setAccountPhone] = useState(eo?.accountPhone ? fmtPhone(eo.accountPhone) : '');
  const [poNumber, setPoNumber] = useState(eo?.poNumber ?? '');
  const [instructions, setInstructions] = useState(eo?.instructions ?? '');
  // הערות להנהלת חשבונות: null = כמו 'הנחיות חיוב' של הלקוח; מקופל עד שפותחים
  const [billing, setBilling] = useState<string | null>(null);
  const [showBilling, setShowBilling] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveContact, setSaveContact] = useState(false); // לשמור איש קשר חדש גם בתיק הלקוח
  const [saveAddress, setSaveAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(0); // מונה: להראות את השורה הלא שלמה בפריטים
  /* הגנה מאובדן: ברגע שהוקלד משהו, סגירה (לחיצה בחוץ, Escape, X, ביטול) שואלת קודם. חלון שלא נגעו בו נסגר מיד */
  const dirty = useRef(false);
  const markDirty = () => { dirty.current = true; };
  const [askClose, setAskClose] = useState(false);
  const stayRef = useRef<HTMLButtonElement>(null);
  const requestClose = () => { if (dirty.current && !busy) setAskClose(true); else onClose(); };
  useEffect(() => { if (askClose) stayRef.current?.focus(); }, [askClose]);
  const formRef = useRef<HTMLFormElement>(null);

  const isNew = mode === 'newCustomer';
  const c = isNew ? undefined : customers.find((x) => x.id === customerId);
  const [plSel, setPlSel] = useState<string | null>(fq ? fq.priceListId ?? '' : null); // מחירון שנבחר בהזמנה; ברירת מחדל – של הלקוח
  // מחירון: מה שנבחר בהזמנה ← של הלקוח ← מחירון הבסיס (רק בהזמנה חדשה; בעריכה – כמו קודם)
  const baseId = baseListId(priceLists, useBasePriceListId());
  const plId = plSel ?? c?.priceListId ?? (eo ? '' : baseId);
  const priceList = priceLists.find((p) => p.id === plId);
  // סוגי המשלוח מהמחירון (לשונית "משלוח") – לבוחר. ההזמנה שומרת רק את הסכום; הסוג שנבחר זכור עד שמקלידים סכום אחר
  const feeTiers: FeeOption[] = (priceList?.items ?? []).filter((i) => i.active && i.category === DELIVERY_CAT).map((i) => ({ id: i.id, name: i.name, price: i.price }));
  const [feeTier, setFeeTier] = useState<string | undefined>();
  const branchObj = branches.find((b) => b.id === branch?.branchId);
  const clearErr = (...k: string[]) => setErrors((e) => { const n = { ...e }; k.forEach((x) => delete n[x]); return n; });

  /* בחירת לקוח טוענת את מה שקבוע אצלו: תשלום, טלפון הקפה, כתובת, הנחיות, סניף מועדף.
     איש הקשר לא נטען לבד – הוא משתנה מהזמנה להזמנה, ולכן מוצע לבחירה ("האם זה איש הקשר?") כדי שלא תצא הזמנה עם איש קשר ישן. */
  useEffect(() => {
    if (!c) return;
    if (eo && !customerChanged.current) return; // עריכה: הפרטים כבר מההזמנה
    if (eo) toast({ message: <>נטענו הפרטים הקבועים של {c.name}: אמצעי תשלום, טלפון הקפה וכתובת. איש הקשר התאפס.</> });
    const addr = c.addresses[0];
    const fromQuote = prefill.current === c.id;
    if (!fromQuote) prefill.current = null;
    setMethod(c.paymentMethod);
    setMethodNote('');
    setAccountPhone(c.accountPhone ? fmtPhone(c.accountPhone) : '');
    setAddressId(fromQuote && address ? c.addresses.find((a) => a.address.trim() === address.trim())?.id ?? '' : addr?.id ?? '');
    if (!fromQuote || !address) setAddress(addr?.address ?? c.businessAddress ?? '');
    setSaveContact(false);
    setSaveAddress(false);
    if (addr?.preferredBranchId && branches.some((b) => b.id === addr.preferredBranchId)) {
      const b = branches.find((x) => x.id === addr.preferredBranchId)!;
      setBranch((cur) => cur ?? { branchId: b.id, clusterId: b.clusterId });
    }
    if (fromQuote) return;
    setContactId('');
    setContact({ name: '', phone: '' });
    if (eo) return; // עריכה: הפריטים והמחירון של ההזמנה נשארים גם כשמחליפים לקוח
    // עם הבוחר (שלב 12) הפריטים נשארים, והמחירים מתעדכנים לפי המחירון של הלקוח רק באישור (RepriceDialog)
    if (!picker) setLines([]);
    setPlSel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id]);


  /* עריכה: האשכול של הסניף השמור (נדרש לבוחר הסניפים) – אחרי שהסניפים נטענו */
  useEffect(() => {
    if (!eo || !branch || branch.clusterId) return;
    const b = branches.find((x) => x.id === branch.branchId);
    if (b) setBranch({ branchId: b.id, clusterId: b.clusterId });
  }, [branches]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- פריטים ומחיר ---------- */
  const catalog = useCatalog(priceList, c, delivery);
  const { menu, loading: menuLoading } = useMenu();
  // מהצעה: כשהתפריט נטען – שורות הפיצה מקבלות את שם המנה, המיקס / ההרכב כתוספות, וסימון "חסרות תוספות" איפה שצריך לכתוב (quoteLineToMenu)
  const quoteFixed = useRef(false);
  useEffect(() => {
    if (!fq || menuLoading || quoteFixed.current) return;
    quoteFixed.current = true;
    setLines((ls) => ls.map((l) => quoteLineToMenu(l, menu)));
  }, [menuLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  useRepriceOnDelivery(delivery, catalog, setLines, (n) => { if (n) toast({ message: <>המחירים עודכנו ל{delivery === 'pickup' ? 'איסוף עצמי' : 'משלוח'}</> }); }, !!eo || picker);
  /* עם הבוחר (שלב 12): החלפת מחירון / משלוח-איסוף / לקוח – מציגים אילו מחירים ישתנו ומעדכנים רק באישור. בעריכה – מחירים קפואים */
  const [reprice, setReprice] = useState<{ why: string; changes: PriceChange[] } | null>(null);
  const priceSig = [plId, delivery, c?.id ?? ''];
  const prevSig = useRef(priceSig);
  useEffect(() => {
    const [pl0, d0, c0] = prevSig.current;
    if (pl0 === plId && d0 === delivery && c0 === (c?.id ?? '')) return;
    prevSig.current = priceSig;
    if (!picker || eo) return;
    const changes = repriceDiff(menu, catalog, lines.filter((l) => !isBlank(l)).map((l) => ({ ...l, manual: l.manualPrice })));
    if (!changes.some((x) => !x.manual)) return;
    const why = d0 !== delivery ? `עברתם ל${delivery === 'pickup' ? 'איסוף עצמי' : 'משלוח'}` : c0 !== (c?.id ?? '') ? 'הוחלף לקוח' : priceList ? `המחירון עכשיו "${priceList.name}"` : 'בלי מחירון';
    setReprice({ why, changes });
  }, [priceSig.join('|'), catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyReprice = (keys: string[]) => {
    const by = new Map(reprice!.changes.map((x) => [x.key, x]));
    setLines((ls) => ls.map((l) => { const x = keys.includes(l.key) ? by.get(l.key) : undefined; return x ? { ...l, unitPrice: x.to, manualPrice: undefined, pText: undefined, ...(x.itemId ? { itemId: x.itemId } : {}) } : l; }));
    toast({ message: <>עודכנו <Ltr>{keys.length}</Ltr> מחירים</> });
    setReprice(null);
  };
  const past = !eo && !!date && date < today; // תאריך שעבר – הזמנה לתיעוד בלבד (לא בעריכה)
  const real = lines.filter((l) => !isBlank(l)); // השורה הריקה שבסוף הטבלה לא נחשבת
  const linesTotal = roundMoney(real.reduce((t, l) => t + l.qty * l.unitPrice, 0));
  const badLine = real.find(lineProblem); // שורה שהתחילו למלא בלי כמות / סוג – חוסמת שמירה
  // שורות בלי מחיר כשבאחרות יש מחיר: הסכום יוצא נמוך בשקט. לא חוסם – מופיע ב"חסרים" עם שם הסוג
  const unpriced = [...new Set(real.filter((l) => priceMissing(l, pricesUsed(real))).map((l) => l.name.trim() || categoryOf(l)))];
  // פיצה מהצעה שעוד לא נכתבו לה תוספות – לא חוסם, מופיע ב"חסרים" ונפתח לעריכה בלחיצה
  const noTops = [...new Set(real.filter((l) => l.noTops).map((l) => l.name.trim()))];
  const useLines = real.length > 0;
  // דמי המשלוח נוספים לסכום הפריטים
  const feeValue = delivery === 'delivery' ? money(fee) : 0;
  const total = roundMoney(linesTotal + feeValue);
  const canOverride = real.length > 0 || feeValue > 0;
  // פריטים בלי מחיר: הסכום הכולל להזמנה נכתב ישירות (כמו היום), בלי "שונה ידנית"
  const totalOnly = real.length > 0 && linesTotal === 0;
  const finalAmount = canOverride && override !== null ? money(override) : total;
  const isManual = canOverride && override !== null && finalAmount !== total;

  /* ---------- כפילויות ---------- */
  // בעריכה – רק כשהזיזו את ההזמנה (לקוח / תאריך / שעה / סניף), לא על הזמנה דומה שכבר הייתה שם
  const moved = !eo || eo.customerId !== customerId || eo.date !== date || eo.time !== time || eo.branchId !== (branch?.branchId ?? '');
  const dup = isNew || !moved ? undefined : findDuplicate(eo ? orders.filter((o) => o.id !== eo.id) : orders, { customerId, date, time, branchId: branch?.branchId ?? '' }, thresholds.nearMinutes);
  const ncPhone = cleanPhone(nc.contactPhone);
  const ncTax = cleanTaxId(nc.taxId);
  const taxTwin = isNew && ncTax ? customers.find((x) => x.taxId === ncTax && x.status !== 'merged') : undefined;
  const similar = useMemo(() => {
    if (!isNew) return [];
    const out: { c: Customer; why: string }[] = [];
    customers.filter((x) => x.status !== 'merged').forEach((x) => {
      if (nc.name.trim().length >= 3 && isSimilar(x.name, nc.name)) out.push({ c: x, why: 'שם דומה' });
      else if (ncPhone.length >= 9 && (x.contacts.some((p) => p.phone === ncPhone) || x.accountPhone === ncPhone)) out.push({ c: x, why: 'אותו טלפון' });
    });
    return out.slice(0, 3);
  }, [isNew, customers, nc.name, ncPhone]);

  const pickExisting = (x: Customer) => { setCustomerId(x.id); setMode('full'); setErrors({}); };

  /* איש קשר או כתובת שהוקלדו ואינם בתיק הלקוח – מציעים לשמור גם שם */
  const contactPhoneClean = cleanPhone(contact.phone);
  const newContact = !!c && !contactId && !!(contact.name.trim() || contactPhoneClean) && !c.contacts.some((p) => (contactPhoneClean && p.phone === contactPhoneClean) || (!contactPhoneClean && p.name === contact.name.trim()));
  const newAddress = !!c && delivery === 'delivery' && !!address.trim() && !c.addresses.some((a) => a.address.trim() === address.trim());

  // בעריכה – גם הערוץ השמור, אם הושבת מאז
  const channels = (lists?.channels ?? []).filter((x) => x.active || (eo && x.id === eo.channelId));
  const methods = (lists?.paymentMethods ?? []).filter((m) => m.active || m.id === method || m.id === nc.paymentMethod);
  const effMethod = isNew ? nc.paymentMethod : method;
  const effAccountPhone = isNew ? nc.accountPhone : accountPhone;
  const methodLabel = methods.find((m) => m.id === effMethod)?.label ?? METHOD_LABEL[effMethod] ?? effMethod;

  /* ---------- בדיקה ושמירה ---------- */
  /* שני סוגי בעיות: שגיאה (חוסמת – למשל ח.פ שגוי או מספר כרטיס) ופרט חסר (לא חוסם – אחרי אישור נשמר ומסומן באדום). */
  const check = () => {
    const e: Record<string, string> = {};
    const m: Record<string, string> = {};
    if (isNew) {
      if (!nc.name.trim()) e.ncName = 'חובה: שם הלקוח';
      const te = taxIdError(nc.taxId); if (te) e.ncTax = te;
      if (taxTwin) e.ncTax = `ח.פ הזה כבר שייך ל"${taxTwin.name}"`;
      if (!ncPhone) m.ncPhone = MISS;
      else { const pe = phoneError(nc.contactPhone); if (pe) e.ncPhone = pe; }
    } else {
      if (!c) e.customer = 'חובה: בחר לקוח';
      if (!contact.phone.trim()) m.contactPhone = MISS;
      else if (!(eo && cleanPhone(contact.phone) === (eo.contactPhone ?? ''))) { const pe = phoneError(contact.phone); if (pe) e.contactPhone = pe; }
    }
    if (!date) e.date = 'חובה: תאריך אספקה';
    if (!time) m.time = MISS;
    else if (!/^\d{2}:\d{2}$/.test(time)) e.time = 'שעה לא תקינה';
    if (!branch) m.branch = MISS;
    // ערוץ חובה – חריג לכלל "שמירה עם פרטים חסרים מותרת": בלי ערוץ אי אפשר לשמור (הפילוח "לפי ערוץ" נשען עליו)
    // בעריכה של הזמנה ישנה בלי ערוץ מהרשימה – לא חוסם (הערוץ חובה רק ביצירה)
    if ((!eo || eo.channelId || channelId) && (!channelId || !channels.some((x) => x.id === channelId))) e.channel = 'בחרו ערוץ';
    if (callRef.trim().length > 60) e.callRef = 'מספר קריאה: עד 60 תווים';
    if (delivery === 'delivery' && !address.trim()) m.address = MISS;
    if (isManual && finalAmount <= 0) m.final = MISS;
    if (totalOnly && !isManual) m.amount = 'אין מחיר: מלאו מחיר בשורות או סכום כולל'; // בלי פריטים – חסר "פריטים" בלבד
    if (real.some(lineProblem)) e.amount = 'בשורה המסומנת באדום חסרים כמות או סוג / מוצר';
    if (real.some((l) => CARD_RE.test(lineText(l)))) e.amount = 'אסור לרשום כאן מספר כרטיס אשראי';
    if (!real.length) m.contents = MISS;
    if (unpriced.length) m.prices = MISS;
    if (noTops.length) m.tops = MISS;
    if (past && !outcome) e.outcome = 'בהזמנה בתאריך שעבר – בחרו מה קרה בה';
    if (past && outcome === 'cancelled' && !pastReason.trim()) e.outcome = 'חובה: סיבת הביטול';
    if (past && outcome === 'partial' && !pastReason.trim()) e.outcome = 'חובה: מה סופק בפועל';
    if (CARD_RE.test(pastReason)) e.outcome = 'אסור לרשום כאן מספר כרטיס אשראי';
    if (c?.poRequired && !poNumber.trim()) m.po = MISS;
    if (effMethod === 'account') {
      if (!cleanPhone(effAccountPhone)) m[isNew ? 'ncAccount' : 'account'] = MISS;
      else if (!(eo && cleanPhone(effAccountPhone) === (eo.accountPhone ?? ''))) { const pe = phoneError(effAccountPhone); if (pe) e[isNew ? 'ncAccount' : 'account'] = pe; }
    }
    if (effMethod === 'other' && !methodNote.trim()) m.methodNote = MISS;
    if (CARD_RE.test(poNumber)) e.po = 'אסור לרשום כאן מספר כרטיס אשראי';
    if (CARD_RE.test(instructions)) e.instructions = 'אסור לרשום כאן מספר כרטיס אשראי';
    if (CARD_RE.test(address)) e.address = 'אסור לרשום כאן מספר כרטיס אשראי';
    return { e, m };
  };
  const live = check();
  // פרטים חסרים לא חוסמים: מוצגים מראש מעל כפתור השמירה, וההזמנה נשמרת בלחיצה אחת ומסומנת כחסרה
  const missKeys = past ? [] : Object.keys(live.m).filter((k, i, a) => MISS_LABEL[k] && a.findIndex((x) => MISS_LABEL[x] === MISS_LABEL[k]) === i);
  const missLabel = (k: string) => (k === 'prices' ? `מחיר ל${unpriced.join(', ')}` : k === 'tops' ? `תוספות ל${noTops.join(', ')}` : MISS_LABEL[k]);
  const missLive = missKeys.map(missLabel);
  // ערוץ חוסם שמירה – נספר עם הפרטים החסרים ומוצג בשורה משלו ("חובה לפני שמירה")
  const needChannel = !!live.e.channel;
  const missCount = missLive.length + (needChannel ? 1 : 0);
  /* קפיצה לשדה החסר */
  const goTo = (k: string) => {
    if (k === 'prices') { setReveal((n) => n + 1); return; }
    if (k === 'tops') { const l = real.find((x) => x.noTops); if (l) { setSheet(false); setLoad({ line: l, as: 'edit', n: ++loadN.current }); } return; }
    const root = formRef.current; if (!root) return;
    const el = k === 'branch' ? root.querySelector<HTMLElement>('.bpick__trigger')
      : k === 'amount' && totalOnly ? root.querySelector<HTMLElement>('[data-field="final"]')
      /* פריטים: שורת הטיוטה בטבלה הפתוחה; בלשונית הפיצות – שורת התוספת הריקה בסוג הפתוח, ואם אין סוג עדיין – "+ סוג פיצה" */
      : k === 'contents' || k === 'amount' ? root.querySelector<HTMLElement>('.ib [data-draft] input, .pgs section.pg [data-line].is-draft input[data-col="tops"], .pgs__foot .btn, .pkl [data-bad] input, .mpk [data-step="type"] button')
      : root.querySelector<HTMLElement>(`[data-field="${k}"]`);
    el?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const validate = () => {
    const { e, m } = check();
    setErrors({ ...m, ...e });
    if (Object.keys(e).length) {
      // הסמן לשגיאה החוסמת הראשונה לפי סדר הטופס. שורה לא שלמה בפריטים – עוברים ללשונית שלה
      requestAnimationFrame(() => {
        const root = formRef.current; if (!root) return;
        const isItems = (el: HTMLElement) => el.classList.contains('ib') || el.classList.contains('pkl');
        const first = [...root.querySelectorAll<HTMLElement>('[data-field], .ib, .pkl')].find((el) => (isItems(el) ? !!e.amount : !!e[el.dataset.field ?? '']));
        if (first && isItems(first)) { setReveal((n) => n + 1); return; }
        first?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        first?.focus({ preventScroll: true });
      });
      return false;
    }
    return true;
  };

  /* בעריכה: האם נגעו בפריטים / דמי המשלוח / הסכום. אם לא – הסכום והפריטים לא נשלחים בכלל (הזמנה ישנה עם "תכולה" בטקסט נשארת כמו שהיא) */
  const pricingTouched = () => !!eo && (
    JSON.stringify(toSaved(lines)) !== JSON.stringify(toSaved(eo.items.map((it) => ({ ...it, key: '' }))))
    || (delivery === eo.delivery && feeValue !== (eo.delivery === 'delivery' ? eo.deliveryFee ?? 0 : 0))
    // סכום – רק כשיש ממה לחשב אותו (פריטים או דמי משלוח); בלי פריטים הסכום השמור לא נוגעים בו
    || (canOverride && Math.abs(finalAmount - eo.amount) > 0.004));

  const submit = async () => {
    if (busy || !validate()) return;
    const b = branchObj; // אפשר לשמור בלי סניף – ההזמנה תסומן כחסרה עד שישובץ
    const keepBranch = !!eo && branch?.branchId === eo.branchId; // עריכה בלי החלפת סניף – הפרטים השמורים כמו שהם
    const customerName = isNew ? nc.name.trim() : c!.name;
    const input: NewOrderInput = {
      customerId: c?.id ?? '',
      customerName,
      date, time,
      ...(keepBranch ? { branchId: eo!.branchId, branchName: eo!.branchName, branchPhone: eo!.branchPhone, cluster: eo!.cluster } : {
        branchId: b?.id ?? '', branchName: b?.name ?? '', branchPhone: b?.phone ?? '',
        cluster: b ? clusters.find((x) => x.id === b.clusterId)?.name ?? '' : '',
      }),
      amount: finalAmount,
      calcAmount: isManual && !totalOnly ? total : undefined,
      // כל הזמנה שנכנסת למערכת כבר אושרה על ידי הלקוח
      status: past ? (outcome === 'cancelled' ? 'cancelled' : outcome === 'partial' ? 'partial' : 'delivered') : 'approved',
      payment: past ? (outcome === 'cancelled' ? 'cancelled' : pastQ.trim() ? 'paid' : 'pending') : 'pending',
      ...(past ? {
        backfill: true,
        ...(outcome === 'late' ? { late: { minutes: Number(lateMin.replace(/\D/g, '')) || 0 } } : {}),
        ...(outcome === 'cancelled' ? { cancelReason: pastReason.trim() } : {}),
        ...(outcome === 'partial' ? { partialNote: pastReason.trim() } : {}),
        ...(pastQ.trim() ? { qNumber: pastQ.trim(), qAmount: finalAmount } : {}),
      } : {}),
      method: effMethod,
      methodLabel,
      methodNote: effMethod === 'other' ? methodNote.trim() || undefined : undefined,
      accountPhone: effMethod === 'account' ? cleanPhone(effAccountPhone) : undefined,
      handler: profile?.name ?? '',
      handlerUid: profile?.uid,
      channelId, channel: channels.find((x) => x.id === channelId)?.label ?? '',
      callRef: callRef.trim() || undefined,
      delivery,
      address: delivery === 'delivery' ? address.trim() || undefined : undefined,
      contactName: (isNew ? nc.contactName : contact.name).trim() || undefined,
      contactPhone: cleanPhone(isNew ? nc.contactPhone : contact.phone) || undefined,
      poRequired: !!c?.poRequired,
      poNumber: poNumber.trim() || undefined,
      items: useLines ? toSaved(lines) : [],
      deliveryFee: feeValue || undefined,
      instructions: instructions.trim() || undefined,
      billingNote: (billing ?? c?.billingInstructions ?? '').trim() || undefined,
    };
    if (eo) {
      /* עריכה: רק השדות ששונו לעומת תמונת המצב, מתוך רשימת שדות מותרים (לא מטפל, סטטוס, יוצר, הערות להנה"ח).
         ואז, לפי הסדר: חלון "שינוי אחרי הקלדה ל-Q" ← סיבה בחודש נעול ← שמירה מול תמונת המצב (התנגשות = ConflictDialog) */
      const patch = editPatch(eo, input, { pricingTouched: pricingTouched() });
      if (!Object.keys(patch).length) { toast({ message: <>לא שונה דבר · הזמנה <Ltr>{eo.id}</Ltr></> }); onClose(); return; }
      setBusy(true);
      const result = await requestChange(eo, patch, 'עריכת ההזמנה', eo);
      setBusy(false);
      // בוטל באחד החלונות או נכשל – הטופס נשאר פתוח עם כל מה שהוקלד
      if (result === 'cancelled') return;
      if (result === 'failed') { setErrors({ form: 'השינויים לא נשמרו – בדקו חיבור ונסו שוב' }); return; }
      if (result === 'saved' && c && ((saveContact && newContact) || (saveAddress && newAddress))) {
        updateCustomer(c, {
          ...(saveContact && newContact ? { contacts: [...c.contacts, { id: newId(), name: contact.name.trim(), role: '', phone: contactPhoneClean, email: '', primary: c.contacts.length === 0 }] } : {}),
          ...(saveAddress && newAddress ? { addresses: [...c.addresses, { id: newId(), label: '', address: address.trim(), directions: '', preferredBranchId: branchObj?.id ?? '' }] } : {}),
        }, `נוסף מתוך עריכת הזמנה ${eo.id}`).catch(() => toast({ tone: 'error', message: 'השמירה בתיק הלקוח נכשלה – אפשר להוסיף שם ידנית' }));
      }
      onClose();
      return;
    }
    const draft = isNew ? {
      ...EMPTY_CUSTOMER,
      name: nc.name.trim(), type: nc.type, taxId: ncTax, paymentMethod: nc.paymentMethod,
      accountPhone: nc.paymentMethod === 'account' ? cleanPhone(nc.accountPhone) : '',
      contacts: nc.contactName.trim() || ncPhone ? [{ id: newId(), name: nc.contactName.trim(), role: '', phone: ncPhone, email: '', primary: true }] : [],
      addresses: delivery === 'delivery' && address.trim() ? [{ id: newId(), label: 'כתובת אספקה', address: address.trim(), directions: '', preferredBranchId: b?.id ?? '' }] : [],
      instructions: '',
    } : undefined;
    setBusy(true);
    if (fq) {
      // ההצעה כבר הפכה להזמנה (בחלון אחר / משתמש אחר) – פותחים את ההזמנה הקיימת במקום ליצור כפולה
      const was = await quoteOrderedAs(fq.id).catch(() => undefined);
      if (was) {
        setBusy(false);
        toast({ message: <>הצעה <Ltr>{fq.id}</Ltr> כבר הפכה להזמנה{was > 0 && <> <Ltr>{was}</Ltr></>} – לא נוצרה הזמנה נוספת</> });
        onClose();
        if (was > 0) panel.open(was);
        return;
      }
      input.quoteId = fq.id;
    }
    try {
      const n = await createOrder(input, draft);
      if (c && ((saveContact && newContact) || (saveAddress && newAddress))) {
        // ההזמנה כבר נשמרה; אם עדכון התיק נכשל – רק מודיעים
        await updateCustomer(c, {
          ...(saveContact && newContact ? { contacts: [...c.contacts, { id: newId(), name: contact.name.trim(), role: '', phone: contactPhoneClean, email: '', primary: c.contacts.length === 0 }] } : {}),
          ...(saveAddress && newAddress ? { addresses: [...c.addresses, { id: newId(), label: '', address: address.trim(), directions: '', preferredBranchId: branchObj?.id ?? '' }] } : {}),
        }, `נוסף מתוך הזמנה ${n}`).catch(() => toast({ tone: 'error', message: 'ההזמנה נשמרה, אבל השמירה בתיק הלקוח נכשלה – אפשר להוסיף שם ידנית' }));
      }
      if (poFile) {
        // הקובץ נשמר אחרי ההזמנה; אם נכשל – ההזמנה כבר שמורה ואפשר לצרף שוב מהתיק
        await uploadOrderDoc(n, poFile, input.customerId || '').catch(() => toast({ tone: 'error', message: <>ההזמנה נשמרה, אבל צירוף תעודת הרכש נכשל – אפשר לצרף אותה מתיק ההזמנה <Ltr>{n}</Ltr></> }));
      }
      if (fq) {
        // ההזמנה כבר נשמרה; אם סימון ההצעה נכשל – רק מודיעים
        await setQuoteStatus(fq, 'ordered', '', { orderId: n }).catch((x) => toast({ tone: 'error', message: x instanceof QuoteOrderedError
          ? <>הזמנה <Ltr>{n}</Ltr> נשמרה, אבל הצעה <Ltr>{fq.id}</Ltr> כבר הפכה קודם להזמנה <Ltr>{x.orderId ?? ''}</Ltr> – בדקו שאין הזמנה כפולה</>
          : <>ההזמנה נשמרה, אבל סימון הצעה <Ltr>{fq.id}</Ltr> נכשל – סמנו אותה ידנית</> }));
      }
      toast({
        message: <>הזמנה <Ltr>{n}</Ltr> נשמרה{fq && <> מהצעה <Ltr>{fq.id}</Ltr></>} · {customerName} · {date === today ? 'היום' : date === tomorrow ? 'מחר' : <Ltr>{fmtDate(date)}</Ltr>} <Ltr>{time}</Ltr>{missLive.length > 0 && <> · <b>חסרים פרטים – מסומנת להשלמה</b></>}</>,
        action: { label: 'פתח תיק', run: () => panel.open(n) },
      });
      onClose();
    } catch (e) {
      setErrors({ form: `${saveError(e)}. שום דבר לא נשמר.` });
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] ? <span className={`cform__err ${errors[k] === MISS ? 'cform__err--miss' : ''}`} id={`no-${k}`} role={errors[k] === MISS ? undefined : 'alert'}>{errors[k]}</span> : null;
  const inv = (k: string) => ({ 'data-field': k, 'aria-invalid': (!!errors[k] && errors[k] !== MISS) || undefined, 'data-miss': errors[k] === MISS || undefined, 'aria-describedby': errors[k] ? `no-${k}` : undefined });
  const customerChosen = isNew ? nc.name.trim().length > 0 : !!c;
  const saveLabel = badLine ? `השלם שורה ב${categoryOf(badLine)}` : eo ? 'שמור שינויים' : `${dup ? 'שמור כהזמנה נוספת' : isNew ? (similar.length ? 'שמור כלקוח חדש והזמנה' : 'שמור לקוח והזמנה') : 'שמור הזמנה'}${
    missCount && customerChosen ? ` עם ${missCount === 1 ? 'פרט חסר' : `${missCount} פרטים חסרים`}` : ''}`;
  const fade = reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 } } : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } };

  /* ---------- חלקי הטופס ---------- */
  const whenSection = (
    <Row>
      <L label="תאריך אספקה" req>
        <div className="no-date">
          <input type="date" className="input input--ltr" value={date} onChange={(e) => { setDate(e.target.value); clearErr('date'); }} {...inv('date')} />
          <div className="seg" role="group" aria-label="קיצור תאריך">
            <button type="button" className={date === today ? 'is-on' : ''} aria-pressed={date === today} onClick={() => { setDate(today); clearErr('date'); }}>היום</button>
            <button type="button" className={date === tomorrow ? 'is-on' : ''} aria-pressed={date === tomorrow} onClick={() => { setDate(tomorrow); clearErr('date'); }}>מחר</button>
          </div>
        </div>
        {date && !errors.date && <span className="cform__hint muted">יום {weekday(date)}</span>}
        {err('date')}
      </L>
      <L label="שעה">
        <input type="time" step={900} className="input input--ltr no-time" value={time} onChange={(e) => { setTime(e.target.value); clearErr('time'); }} {...inv('time')} />
        {err('time')}
      </L>
    </Row>
  );

  const branchField = (
    <div className="cform__field" {...(errors.branch ? { 'data-invalid': true } : {})}>
      <BranchPicker label="סניף" value={branch} onChange={(v) => { setBranch(v); clearErr('branch'); }} preferredId={c?.addresses.find((a) => a.id === addressId)?.preferredBranchId} />
      {err('branch')}
    </div>
  );


  const deliveryFields = (
    <>
      <Row>
        <L label="סוג" group>
          <RadioSeg label="משלוח או איסוף" value={delivery} onChange={setDelivery} options={[{ value: 'delivery', label: 'משלוח' }, { value: 'pickup', label: 'איסוף עצמי' }]} />
        </L>
      </Row>
      {!isNew && c && c.contacts.length > 0 && (
        contactId ? (
          <p className="no-suggest no-suggest--on"><Check size={14} aria-hidden="true" /> מאנשי הקשר השמורים של הלקוח
            <button type="button" className="link" onClick={() => { setContactId(''); setContact({ name: '', phone: '' }); }}>מישהו אחר</button></p>
        ) : (
          <div className="no-suggest" role="group" aria-label="אנשי הקשר השמורים של הלקוח">
            <span className="no-suggest__q">האם זה איש הקשר?</span>
            {[...c.contacts].sort((a, b) => Number(b.primary) - Number(a.primary)).map((p) => (
              <button type="button" key={p.id} className="chip" onClick={() => { setContactId(p.id); setContact({ name: p.name, phone: p.phone ? fmtPhone(p.phone) : '' }); setSaveContact(false); clearErr('contactName', 'contactPhone'); }}>
                {p.name}{p.phone && <> · <Ltr>{fmtPhone(p.phone)}</Ltr></>}{p.role && <span className="muted"> · {p.role}</span>}
              </button>
            ))}
          </div>
        )
      )}
      {!isNew && (
        <Row>
          <L label="איש קשר לקבלת ההזמנה">
            <input className="input" value={contact.name} onChange={(e) => { setContact({ ...contact, name: e.target.value }); setContactId(''); clearErr('contactName'); }} placeholder="מי מקבל את ההזמנה" {...inv('contactName')} />
            {err('contactName')}
          </L>
          <L label="טלפון">
            <input className="input input--ltr" inputMode="tel" value={contact.phone} onChange={(e) => { setContact({ ...contact, phone: e.target.value }); setContactId(''); clearErr('contactPhone'); }} placeholder="05X-XXXXXXX" {...inv('contactPhone')} />
            {err('contactPhone')}
          </L>
        </Row>
      )}
      {newContact && (
        <label className="no-keep"><input type="checkbox" checked={saveContact} onChange={(e) => setSaveContact(e.target.checked)} /> לשמור את איש הקשר הזה גם בתיק הלקוח</label>
      )}
      {delivery === 'delivery' && (
        <Row>
          {!isNew && c && c.addresses.length > 1 && (
            <L label="כתובת שמורה">
              <select className="input" value={addressId} onChange={(e) => { const a = c.addresses.find((x) => x.id === e.target.value); setAddressId(e.target.value); setAddress(a?.address ?? ''); }}>
                {c.addresses.map((a) => <option key={a.id} value={a.id}>{a.label || a.address}</option>)}
              </select>
            </L>
          )}
          <L label="כתובת אספקה" wide={!(c && c.addresses.length > 1)}>
            <input className="input" value={address} onChange={(e) => { setAddress(e.target.value); clearErr('address'); }} placeholder="רחוב, מספר, עיר" {...inv('address')} />
            {err('address')}
          </L>
        </Row>
      )}
      {newAddress && (
        <label className="no-keep"><input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} /> לשמור את הכתובת הזו גם בתיק הלקוח</label>
      )}
    </>
  );

  /* ---------- הבוחר והרשימה החיה (שלב 12) ---------- */
  const [load, setLoad] = useState<PickerLoad | null>(null);
  const loadN = useRef(0);
  const [sheet, setSheet] = useState(false); // טלפון: הרשימה בגיליון מהפס התחתון
  const usedPrices = pricesUsed(real);
  const touch = () => { clearErr('amount', 'contents'); markDirty(); };
  const patchLine = (key: string, patch: Partial<Line>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); touch(); };
  const pickRows: PickedRow[] = real.map((l) => {
    const cat = categoryOf(l);
    const src = lineSource(menu, catalog, { ...l, manual: l.manualPrice });
    return {
      key: l.key, group: cat, name: l.name.trim(), qty: l.qty, unitPrice: l.unitPrice, free: l.free,
      // כמו בפירוט לסניף: פיצה בלי תוספות – "ללא תוספת"
      detail: [toppingText(l) || (cat === PIZZA && l.menuId ? 'ללא תוספת' : ''), l.detail?.trim()].filter(Boolean).join(' · '),
      // בהזמנה בלי מחירים בכלל (סכום כולל בלבד) – בלי תג "חסר מחיר" בכל שורה
      source: src === 'missing' && !usedPrices ? undefined : l.fromQuote && src === 'manual' ? 'quote' : src,
      need: l.noTops ? 'חסרות תוספות' : undefined,
      fromMenu: !!l.menuId,
      oldGroup: cat === OTHER && l.group && l.group !== 'כללי' && l.group !== OTHER ? l.group : undefined,
      tops: l.menuId || l.parts?.length ? undefined : cat === PIZZA || l.toppings?.length ? (l.toppings ?? []).join(', ') : undefined,
      problem: lineProblem(l) ? (!l.name.trim() ? 'חסר שם מוצר' : 'חסרה כמות') : undefined,
    };
  });
  const list = (
    <PickedList rows={pickRows} reveal={reveal} editingKey={load?.as === 'edit' ? load.line.key : null}
      onQty={(key, qty) => patchLine(key, { qty })}
      onPrice={(key, unit) => { const l = lines.find((x) => x.key === key); const hit = l ? matchLine(menu, catalog, l) : {}; patchLine(key, { unitPrice: unit, pText: undefined, free: undefined, manualPrice: unit > 0 && unit !== hit.unit ? true : undefined, fromQuote: undefined }); }}
      onFree={(key, free) => patchLine(key, free ? { free: true, unitPrice: 0, manualPrice: undefined, pText: undefined, fromQuote: undefined } : { free: undefined })}
      onEdit={(key) => { const l = lines.find((x) => x.key === key); if (l) { setSheet(false); setLoad({ line: l, as: 'edit', n: ++loadN.current }); } }}
      onDup={(key) => {
        const l = lines.find((x) => x.key === key); if (!l) return;
        // מהתפריט – עותק נפתח בבוחר לשינוי ו"הוסף"; שורה חופשית – משוכפלת מיד מתחתיה
        if (l.menuId) { setSheet(false); setLoad({ line: { ...l, key: newId() }, as: 'copy', n: ++loadN.current }); return; }
        setLines((ls) => { const i = ls.findIndex((x) => x.key === key); const n = [...ls]; n.splice(i + 1, 0, { ...l, key: newId() }); return n; }); touch();
      }}
      onRemove={(key) => {
        const before = lines; const l = lines.find((x) => x.key === key);
        setLines((ls) => ls.filter((x) => x.key !== key)); if (load?.line.key === key) setLoad(null); touch();
        toast({ message: <>"{l?.name.trim() || 'שורה'}" הוסרה</>, onUndo: () => setLines(before) });
      }}
      onInline={(key, { name, tops }) => patchLine(key, { name, ...(tops !== undefined ? { toppings: splitPart(tops) } : {}) })}
      empty="בוחרים מנה בבוחר – היא נכנסת לכאן" title="פריטים בהזמנה" />
  );

  const legacyContents = eo?.contents?.trim() ? <p className="no-pricenote" role="note"><b>פירוט ישן (טקסט):</b> {eo.contents}</p> : null;
  const itemsSection = (
    <Section title="פריטים ומחיר">
      {c?.priceNote && <p className="no-pricenote" role="note"><b>הערת מחיר:</b> {c.priceNote}</p>}
      {/* מקור המחיר: מחירון (של הלקוח, כללי, או בלי); משלוח/איסוף נקבע בחלק "אספקה" */}
      {legacyContents}
      <PriceSource lists={priceLists} customer={c} value={plId} onChange={setPlSel} delivery={delivery} base={baseId} />
      <div className={picker ? 'no-build' : undefined}>
      {picker && <MenuPicker catalog={catalog} onCategory={setPickCat} counts={(n) => real.filter((l) => categoryOf(l) === n).reduce((t, l) => t + l.qty, 0)} other
        fee={delivery === 'delivery' ? {
          options: feeTiers, amount: fee,
          chosen: feeTier && feeTiers.some((t) => t.id === feeTier && String(t.price ?? '') === fee) ? feeTier : feeTiers.find((t) => t.price && String(t.price) === fee)?.id,
          onPick: (o) => { setFeeTier(o?.id); setFee(o?.price ? String(o.price) : ''); markDirty(); },
          onAmount: (t) => { setFeeTier(undefined); setFee(t); markDirty(); },
        } : undefined}
        load={load} onCancelLoad={() => setLoad(null)}
        onUpdate={(key, l) => { setLines((ls) => ls.map((x) => (x.key === key ? { ...l, key } : x))); touch(); }}
        onAdd={(l) => { setLines((ls) => [...ls, l]); touch(); }} />}
      {picker ? list : <ItemsBuilder lines={lines} setLines={setLines} catalog={catalog} onTouched={() => clearErr('amount', 'contents')} revealProblems={reveal} noHints={picker} tab={undefined} />}
      </div>
      {errors.contents && real.length === 0 && <p className="no-items-empty is-err">חסרים פריטים</p>}
      {err('amount')}
      {/* סיכום בשורה אחת: פריטים · דמי משלוח · סה"כ. שינוי הסכום הסופי – רק כשצריך */}
      <div className={`ib-sum ${isManual && !totalOnly ? 'is-manual' : ''}`}>
        <span>פריטים {totalOnly ? <span className="muted">ללא מחיר לשורה</span> : <b><Ltr>{fmtMoney(linesTotal)}</Ltr></b>}</span>
        {delivery === 'delivery' && (
          <label className="ib-sum__fee">דמי משלוח
            <input className="input input--sm input--ltr" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" aria-label="דמי משלוח (₪)" />
          </label>
        )}
        <span className="ib-sum__total">סה"כ לחיוב <b><Ltr>{fmtMoney(finalAmount)}</Ltr></b></span>
        {totalOnly && (
          <label className="ib-sum__override ib-sum__only">סכום כולל להזמנה
            <input className="input input--sm input--ltr" inputMode="decimal" value={override ?? ''} placeholder="₪" onChange={(e) => { setOverride(e.target.value); clearErr('final', 'amount'); }} aria-label="סכום כולל להזמנה (₪)" {...inv('final')} />
          </label>
        )}
        {canOverride && !totalOnly && (override === null
          ? <button type="button" className="link" onClick={() => setOverride(String(total))}>שנה סכום</button>
          : (
            <span className="ib-sum__override">
              <input className="input input--sm input--ltr" inputMode="decimal" autoFocus value={override} onChange={(e) => { setOverride(e.target.value); clearErr('final'); }} aria-label="סכום לחיוב (לפי הסגירה מול הלקוח)" {...inv('final')} />
              {isManual && <span className="no-final__tag">שונה ידנית · מחושב{' '}<Ltr>{fmtMoney(total)}</Ltr></span>}
              <button type="button" className="link" onClick={() => setOverride(null)}>חזור לחישוב</button>
            </span>
          ))}
      </div>
      {err('final')}
    </Section>
  );

  const pickMethod = (id: string) => { if (isNew) setNc({ ...nc, paymentMethod: id }); else setMethod(id); clearErr('account', 'ncAccount'); };
  const paymentFields = (
    <Row>
      <L label="אמצעי תשלום" group>
        {methods.length <= 4
          ? <RadioSeg label="אמצעי תשלום" value={effMethod} onChange={pickMethod} options={methods.map((m) => ({ value: m.id, label: m.label }))} />
          : (
            <select className="input no-method" aria-label="אמצעי תשלום" value={effMethod} onChange={(e) => pickMethod(e.target.value)}>
              {methods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          )}
        {c && (method === c.paymentMethod
          ? null
          : <span className="cform__hint">שונה בהזמנה הזו בלבד · הקבוע של הלקוח: {methods.find((m) => m.id === c.paymentMethod)?.label ?? METHOD_LABEL[c.paymentMethod] ?? c.paymentMethod} <button type="button" className="link" onClick={() => { setMethod(c.paymentMethod); setAccountPhone(c.accountPhone ? fmtPhone(c.accountPhone) : ''); }}>חזור לקבוע</button></span>)}
      </L>
      {/* "אחר": נפתח שדה לפירוט – מה אמצעי התשלום בפועל */}
      {effMethod === 'other' && (
        <L label="מה אמצעי התשלום?">
          <input className="input" value={methodNote} onChange={(e) => { setMethodNote(e.target.value); clearErr('methodNote'); }} placeholder="למשל: קופון, פיצוי" {...inv('methodNote')} />
          {err('methodNote')}
        </L>
      )}
      {effMethod === 'account' && (
        <L label="טלפון הקפה">
          <input className="input input--ltr" inputMode="tel" value={isNew ? nc.accountPhone : accountPhone} placeholder="05X-XXXXXXX"
            onChange={(e) => { if (isNew) setNc({ ...nc, accountPhone: e.target.value }); else setAccountPhone(e.target.value); clearErr('account', 'ncAccount'); }} {...inv(isNew ? 'ncAccount' : 'account')} />
          {err(isNew ? 'ncAccount' : 'account')}
        </L>
      )}
    </Row>
  );

  const poFields = (
    <>
      <Row>
        <L label="מס' תעודת רכש">
          <input className="input input--ltr" value={poNumber} onChange={(e) => { setPoNumber(e.target.value); clearErr('po'); }} placeholder="אפשר גם אחר כך" {...inv('po')} />
          {err('po')}
          {c?.poRequired && <span className="cform__hint">הלקוח בדרך כלל עובד עם תעודת רכש</span>}
        </L>
      </Row>
      {!eo && <FileDrop file={poFile} onFile={setPoFile} busy={busy} />}
    </>
  );

  const notesFields = (
    <>
      {c?.instructions && <p className="no-pricenote" role="note"><b>הנחיות קבועות של הלקוח:</b> {c.instructions}</p>}
      <L label="הערות להזמנה" wide>
        <textarea className="input cform__ta" rows={2} value={instructions} onChange={(e) => { setInstructions(e.target.value); clearErr('instructions'); }} placeholder="למשל: להגיע לשער האחורי, להתקשר 10 דקות לפני" {...inv('instructions')} />
        {err('instructions')}
      </L>
      {/* פנימי להנהלת החשבונות – מקופל, כדי שלא יתבלבל עם 'הערות להזמנה'. בעריכה – רק בכרטיס ("פרטים נוספים") */}
      {eo ? null : showBilling || billing !== null ? (
        <div className="no-billing-f">
        <L label="הערות להנהלת חשבונות" wide>
          <textarea className="input cform__ta" rows={2} value={billing ?? c?.billingInstructions ?? ''} onChange={(e) => setBilling(e.target.value)} placeholder="למשל: למי לשלוח את החשבונית בסוף החודש" />
        </L>
        </div>
      ) : (
        <p className="no-billing">
          <button type="button" className="link" onClick={() => setShowBilling(true)}>+ הערות להנהלת חשבונות</button>
          {c?.billingInstructions && <span className="muted"> · מהלקוח: {c.billingInstructions}</span>}
        </p>
      )}
    </>
  );

  return (
    <Dialog.Root open onOpenChange={(o) => !o && requestClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="cmd-overlay" />
        <Dialog.Content className={`cform norder norder--${mode} ${picker ? 'norder--build' : ''}`} dir="rtl" aria-describedby={undefined} onPointerDownOutside={keepOpenOnToast} onInteractOutside={keepOpenOnToast} onEscapeKeyDown={(e) => {
            if (askClose) { e.preventDefault(); setAskClose(false); return; } // Escape בשאלה – חוזרים לעריכה
            if ((document.activeElement as HTMLElement | null)?.closest('.ib-table, .pgs, .pkl, .mpk')) e.preventDefault();
          }}
          onChangeCapture={markDirty} onInputCapture={markDirty}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}>
          <div className="cform__head norder__head">
            <Dialog.Title className="udialog__title">{eo ? <>עריכת הזמנה <Ltr>{eo.id}</Ltr></> : fq ? <>הזמנה מהצעה <Ltr>{fq.id}</Ltr></> : 'הזמנה חדשה'}</Dialog.Title>
            {!eo && <div className="seg norder__modes" role="tablist" aria-label="סוג ההזמנה">
              {MODES.map(([m, label, icon]) => (
                <button type="button" key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'is-on' : ''} onClick={() => { setMode(m); setErrors({}); }}>
                  {icon}{label}
                </button>
              ))}
            </div>}
            <Dialog.Close asChild><button className="icon-btn" aria-label="סגור"><X size={16} /></button></Dialog.Close>
          </div>

          <form ref={formRef} className="cform__body" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
            {fq && (
              <p className="no-fromquote" role="note">
                <b>מתוך הצעת מחיר <Ltr>{fq.id}</Ltr>:</b> הלקוח, המועד, המשלוח והפריטים עם המחירים הועתקו.
                {fq.lines.some((l) => l.category === 'פיצות') && ' נשאר לפרט בפיצות סוגים ותוספות (אפשר לפצל שורה לכמה שורות).'} אחרי השמירה ההצעה תסומן "הפכה להזמנה".
                {!fq.customerId && ' הלקוח לא קיים במערכת – ייפתח לו תיק עם הפרטים מההצעה.'}
                {quoteExpired(fq, today) && <b> ההצעה פג תוקפה – כדאי לבדוק שהמחירים עדיין נכונים.</b>}
              </p>
            )}
            {/* החלפת לקוח קיים / לקוח חדש: הופעה רכה בלבד – התוכן לא תלוי בסיום אנימציית יציאה */}
            <motion.div key={mode === 'newCustomer' ? 'n' : 'e'} {...fade} transition={{ duration: 0.18 }}>
                {isNew ? (
                  <Section title="לקוח חדש">
                    <Row>
                      <L label="שם הלקוח" req wide>
                        <input className="input" autoFocus value={nc.name} onChange={(e) => { setNc({ ...nc, name: e.target.value }); clearErr('ncName'); }} placeholder="חברה או אדם פרטי" {...inv('ncName')} />
                        {err('ncName')}
                      </L>
                      <L label="סוג לקוח" group>
                        <RadioSeg label="סוג לקוח" value={nc.type} onChange={(t) => setNc({ ...nc, type: t })} options={[{ value: 'occasional' as const, label: 'מזדמן' }, { value: 'regular' as const, label: 'קבוע' }]} />
                      </L>
                    </Row>
                    <Row>
                      <L label="איש קשר"><input className="input" value={nc.contactName} onChange={(e) => { setNc({ ...nc, contactName: e.target.value }); clearErr('ncContact'); }} {...inv('ncContact')} />{err('ncContact')}</L>
                      <L label="טלפון"><input className="input input--ltr" inputMode="tel" value={nc.contactPhone} onChange={(e) => { setNc({ ...nc, contactPhone: e.target.value }); clearErr('ncPhone'); }} placeholder="05X-XXXXXXX" {...inv('ncPhone')} />{err('ncPhone')}</L>
                    </Row>
                    <Row>
                      <L label="ח.פ / ע.מ"><input className="input input--ltr" inputMode="numeric" value={nc.taxId} onChange={(e) => { setNc({ ...nc, taxId: e.target.value }); clearErr('ncTax'); }} {...inv('ncTax')} />{err('ncTax')}
                        {taxTwin && <button type="button" className="link cform__twin" onClick={() => pickExisting(taxTwin)}>הזמנה ל"{taxTwin.name}" במקום</button>}
                      </L>
                    </Row>
                    {similar.length > 0 && (
                      <div className="cform__warn no-similar">
                        <CircleAlert size={16} aria-hidden="true" />
                        <div>
                          <b>אולי הלקוח כבר קיים?</b>
                          <ul>{similar.map(({ c: x, why }) => <li key={x.id}>{x.name} <span className="muted">({why})</span> · <button type="button" className="link" onClick={() => pickExisting(x)}>הזמנה ללקוח הזה</button></li>)}</ul>
                        </div>
                      </div>
                    )}
                  </Section>
                ) : (
                  <Section title="לקוח">
                    <CustomerPicker customers={customers} value={customerId} invalid={!!errors.customer}
                      onChange={(id) => { if (id !== customerId) customerChanged.current = true; setCustomerId(id); clearErr('customer'); markDirty(); }}
                      onNew={(name) => { if (eo) { toast({ message: 'בעריכה אפשר לבחור רק לקוח קיים' }); return; } setNc((x) => ({ ...x, name })); setMode('newCustomer'); setErrors({}); }} />
                    {err('customer')}
                    {c && c.type === 'occasional' && orders.some((o) => o.customerId === c.id && o.status !== 'cancelled') && (
                      <p className="no-suggest no-regular">
                        <span>לקוח מזדמן שכבר הזמין בעבר – להפוך אותו ל"קבוע"?</span>
                        <button type="button" className="link" onClick={() => updateCustomer(c, { type: 'regular' }, 'הוצע בהזמנה חוזרת')
                          .then(() => toast({ message: <>{c.name} סומן כלקוח קבוע · כדאי להשלים בתיק: מחירון, כתובות והנחיות חיוב</>, action: { label: 'לתיק', run: () => { onClose(); window.location.hash = `#/customers/${c.id}`; } } }))
                          .catch(() => toast({ tone: 'error', message: 'העדכון נכשל – בדוק חיבור' }))}>הפוך לקבוע</button>
                      </p>
                    )}
                  </Section>
                )}
              </motion.div>

            <Section title="מועד וסניף">
              {whenSection}
              {past && (
                <div className="no-past" role="alert">
                  <b><CircleAlert size={16} aria-hidden="true" /> תאריך שעבר – ההזמנה תיכנס לתיעוד בלבד</b>
                  <span>היא תישמר כסגורה, בארכיון ובתיק הלקוח, ולא תקפיץ התראות. בחרו מה קרה בה:</span>
                  <select className="input no-outcome" aria-label="מה קרה בהזמנה" data-field="outcome" value={outcome} onChange={(e) => { setOutcome(e.target.value as typeof outcome); clearErr('outcome'); }}>
                    <option value="">בחרו…</option>
                    {([['delivered', 'סופקה'], ['late', 'סופקה באיחור'], ['partial', 'סופקה חלקית'], ['cancelled', 'בוטלה']] as const).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  {outcome === 'late' && <L label="זמן האיחור (דקות)"><input className="input input--ltr no-past__mins" inputMode="numeric" value={lateMin} onChange={(e) => setLateMin(e.target.value)} placeholder="למשל 20" /></L>}
                  {(outcome === 'cancelled' || outcome === 'partial') && (
                    <L label={outcome === 'cancelled' ? 'סיבת הביטול' : 'מה סופק בפועל'} req>
                      <input className="input" value={pastReason} onChange={(e) => { setPastReason(e.target.value); clearErr('outcome'); }} />
                    </L>
                  )}
                  {outcome && outcome !== 'cancelled' && <L label="מס' הזמנה ב-Q"><input className="input input--ltr no-past__mins" value={pastQ} onChange={(e) => setPastQ(e.target.value)} placeholder="cs000" /></L>}
                  {err('outcome')}
                </div>
              )}
              <Row>{branchField}</Row>
              <Row>
                <L label="ערוץ" req>
                  {/* רשימה סגורה – רק הערוצים הפעילים מ"הגדרות ← רשימות ← ערוצי קבלה" */}
                  <select className={`input no-channel ${channelId ? '' : 'is-empty'}`} value={channelId} onChange={(e) => { setChannelId(e.target.value); clearErr('channel'); }} {...inv('channel')}>
                    <option value="">בחר ערוץ…</option>
                    {channels.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                  {err('channel')}
                </L>
                <L label="מספר קריאה">
                  <input className="input input--ltr" value={callRef} onChange={(e) => { setCallRef(e.target.value); clearErr('callRef'); }} placeholder="לא חובה" maxLength={60} {...inv('callRef')} />
                  {err('callRef')}
                </L>
              </Row>
            </Section>

            {dup && (
              <div className="cform__warn no-dup" role="status">
                <CircleAlert size={16} aria-hidden="true" />
                <div>
                  <b>יש כבר הזמנה דומה:</b> הזמנה <Ltr>{dup.id}</Ltr> · {dup.customerName} · <Ltr>{fmtDate(dup.date)}</Ltr> <Ltr>{dup.time}</Ltr> · {dup.branchName} · <Ltr>{fmtMoney(dup.amount)}</Ltr>
                  <div className="no-dup__actions">
                    <button type="button" className="link" onClick={() => { onClose(); panel.open(dup.id); }}>פתח אותה</button>
                  </div>
                </div>
              </div>
            )}

            <Section title="אספקה">{deliveryFields}</Section>
            {itemsSection}
            <Section title="תשלום">{paymentFields}</Section>
            <Section title="תעודת רכש">{poFields}</Section>
            <Section title="הערות">{notesFields}</Section>

            {errors.form && <p className="cform__formerr" role="alert"><CircleAlert size={16} aria-hidden="true" /> {errors.form}</p>}
          </form>

          {errors.form && <p className="cform__formerr no-formerr" role="alert"><CircleAlert size={16} aria-hidden="true" /> {errors.form}</p>}
          {(missCount > 0 || dup || similar.length > 0 || !!badLine) && (customerChosen || dup || !!badLine) && (
            <ul className="no-missing" aria-live="polite" aria-label="לפני השמירה">
              {badLine && <li className="no-missing__block"><CircleAlert size={16} aria-hidden="true" /><span><b>שורה לא שלמה ב{categoryOf(badLine)}</b> – חסרים כמות או סוג / מוצר, ובלעדיהם אי אפשר לשמור. <button type="button" className="link no-missing__go" onClick={() => setReveal((n) => n + 1)}>הצג</button></span></li>}
              {needChannel && <li><CircleAlert size={16} aria-hidden="true" /><span><b>חובה לפני שמירה:</b> <button type="button" className="link no-missing__go" onClick={() => goTo('channel')}>ערוץ</button></span></li>}
              {missLive.length > 0 && <li><CircleAlert size={16} aria-hidden="true" /><span><b>חסרים:</b> {missKeys.map((k, i) => <span key={k}>{i > 0 && ', '}<button type="button" className="link no-missing__go" onClick={() => goTo(k)}>{missLabel(k)}</button></span>)} – אפשר לשמור עכשיו, וההזמנה תסומן כחסרה עד שישלימו.</span></li>}
              {dup && <li><CircleAlert size={16} aria-hidden="true" /><span><b>יש הזמנה דומה</b> (<Ltr>{dup.id}</Ltr> · <Ltr>{dup.time}</Ltr>) {eo ? '– באותו מועד ולקוח.' : '– השמירה תיצור הזמנה נוספת.'}</span></li>}
              {similar.length > 0 && <li><CircleAlert size={16} aria-hidden="true" /><span><b>לקוח דומה כבר קיים</b> ({similar[0].c.name}) – השמירה תפתח לקוח חדש.</span></li>}
            </ul>
          )}
          {picker && real.length > 0 && (
            <button type="button" className="no-itemsbar" aria-expanded={sheet} aria-controls="no-sheet" onClick={() => setSheet((x) => !x)}>
              <span><Ltr>{real.reduce((t, l) => t + l.qty, 0)}</Ltr> פריטים · <Ltr>{fmtMoney(finalAmount)}</Ltr></span>
              <span className="no-itemsbar__go">{sheet ? 'סגור' : 'פירוט'}</span>
            </button>
          )}
          {picker && sheet && <div className="no-sheet" id="no-sheet">{list}</div>}
          {reprice && <RepriceDialog why={reprice.why} changes={reprice.changes} onApply={applyReprice} onClose={() => setReprice(null)} />}
          {askClose ? (
            <div className="cform__foot no-confirm" role="alertdialog" aria-labelledby="no-confirm-q">
              <span id="no-confirm-q" className="no-confirm__q"><CircleAlert size={16} aria-hidden="true" /> {eo ? 'השינויים עוד לא נשמרו' : 'ההזמנה עוד לא נשמרה'}. לסגור בלי לשמור?</span>
              <Button ref={stayRef} variant="secondary" onClick={() => setAskClose(false)}>המשך לערוך</Button>
              <Button variant="danger" onClick={onClose}>סגור בלי לשמור</Button>
            </div>
          ) : (
          <div className="cform__foot">
            <Button variant="primary" loading={busy} onClick={submit}>{saveLabel}</Button>
            <Button variant="ghost" onClick={requestClose}>ביטול</Button>
            <span className="norder__sum" aria-live="polite">
              {finalAmount > 0 && <><Ltr>{fmtMoney(finalAmount)}</Ltr>{time && <> · <Ltr>{time}</Ltr></>}{branchObj && <> · {branchObj.name}</>}</>}
            </span>
          </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ---------- בחירת לקוח: חיפוש לפי שם, ח.פ או טלפון; בתחתית "+ לקוח חדש" ---------- */
function CustomerPicker({ customers, value, onChange, onNew, invalid }: {
  customers: Customer[]; value: string; onChange: (id: string) => void; onNew: (name: string) => void; invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // הרשימה נפתחת רק בלחיצה (נפתחה לבד – מבלבל). הסמן כבר על השדה: מקלידים שם והחיפוש נפתח עם מה שהוקלד
  useEffect(() => {
    if (value) return;
    const t = setTimeout(() => triggerRef.current?.focus({ preventScroll: true }), 160);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selected = customers.find((c) => c.id === value);

  const options = useMemo(() => {
    const s = q.trim();
    const digits = s.replace(/\D/g, '');
    return customers.filter((c) => c.status === 'active' && (!s || c.name.includes(s)
      || (digits.length >= 3 && (c.taxId.includes(digits) || c.accountPhone.includes(digits) || c.contacts.some((p) => p.phone.includes(digits)))))).slice(0, 30);
  }, [customers, q]);
  const total = options.length + 1;
  const pick = (i: number) => {
    setOpen(false);
    if (i < options.length) { onChange(options[i].id); setQ(''); requestAnimationFrame(() => triggerRef.current?.focus()); }
    else onNew(q.trim());
  };

  return (
    <div className="bpick no-cpick">
      <span className="field__label" id={`${listId}-label`}>בחר לקוח<span className="req">חובה</span></span>
      <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(''); }}>
        <Popover.Trigger asChild>
          <button ref={triggerRef} type="button" onKeyDown={(e) => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setQ(e.key); setOpen(true); } }} className="bpick__trigger" aria-labelledby={`${listId}-label`} aria-haspopup="listbox" aria-expanded={open} aria-invalid={invalid || undefined}>
            {selected ? (
              <span className="bpick__value"><b>{selected.name}</b>{selected.type === 'regular' && <span className="bpick__cluster">קבוע</span>}</span>
            ) : <span className="bpick__placeholder">חפש לקוח לפי שם, ח.פ או טלפון…</span>}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="pop bpick__pop" aria-labelledby={`${listId}-label`} align="start" sideOffset={4} dir="rtl" onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}>
            <input
              ref={inputRef}
              className="input input--sm"
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              placeholder="שם, ח.פ או טלפון"
              role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={`${listId}-${active}`} aria-label="חיפוש לקוח"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % total); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + total) % total); }
                if (e.key === 'Enter') { e.preventDefault(); pick(active); }
              }}
            />
            <ul className="bpick__list" id={listId} role="listbox" aria-label="לקוחות">
              {options.map((c, i) => {
                const pc = primaryContact(c);
                return (
                  <li key={c.id} id={`${listId}-${i}`} role="option" aria-selected={value === c.id}
                    className={`bpick__opt ${active === i ? 'is-active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => pick(i)}>
                    <span className="bpick__check">{value === c.id && <Check size={14} />}</span>
                    <span className="bpick__name">{c.name}</span>
                    <span className="bpick__cluster">{pc?.phone ? <Ltr>{fmtPhone(pc.phone)}</Ltr> : METHOD_LABEL[c.paymentMethod] ?? ''}</span>
                  </li>
                );
              })}
              {options.length === 0 && <li className="bpick__none">{q ? `לא נמצא לקוח "${q}"` : 'אין עדיין לקוחות'}</li>}
              <li id={`${listId}-${options.length}`} role="option" aria-selected={false}
                className={`bpick__opt bpick__add ${active === options.length ? 'is-active' : ''}`} onMouseEnter={() => setActive(options.length)} onClick={() => pick(options.length)}>
                <UserPlus size={16} aria-hidden="true" /> הזמנה ללקוח חדש{q && <> · "{q}"</>}
              </li>
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <fieldset className="cform__sec">
      <legend>{title}{aside}</legend>
      {children}
    </fieldset>
  );
}
function Row({ children }: { children: ReactNode }) { return <div className="cform__row">{children}</div>; }
/* group: שדה שמכיל קבוצת כפתורים – div במקום label, כדי שלחיצה על הכותרת לא תלחץ על הכפתור הראשון */
function L({ label, req, wide, group, children }: { label: string; req?: boolean; wide?: boolean; group?: boolean; children: ReactNode }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={`cform__field ${wide ? 'is-wide' : ''}`}>
      <span className="field__label">{label}{req && <span className="req">חובה</span>}</span>
      {children}
    </Tag>
  );
}
