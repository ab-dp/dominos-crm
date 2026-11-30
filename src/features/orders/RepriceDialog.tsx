/* אישור לפני תמחור מחדש (שלב 12): החלפת מחירון, משלוח ⇄ איסוף או לקוח אחרי שכבר נוספו פריטים.
   מציג אילו מחירים אוטומטיים ישתנו (ישן ← חדש). מחירים ידניים נשארים, אלא אם מסמנים במפורש להחזיר גם אותם למחירון. */
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '../../design/components';
import { Ltr, fmtMoney } from '../../lib/format';
import { Shell } from '../leads/LeadDialogs';
import type { PriceChange } from './pricing';
import './PickedList.css';

export function RepriceDialog({ why, changes, onApply, onClose }: {
  why: string; changes: PriceChange[]; onApply: (keys: string[]) => void; onClose: () => void;
}) {
  const auto = changes.filter((c) => !c.manual);
  const manual = changes.filter((c) => c.manual);
  const [withManual, setWithManual] = useState(false);
  const chosen = withManual ? changes : auto;
  const row = (c: PriceChange) => (
    <li key={c.key} className="rpd__row">
      <span>{c.name}</span>
      <span className="rpd__from">{c.from ? <Ltr>{fmtMoney(c.from)}</Ltr> : 'בלי מחיר'}</span>
      <span aria-hidden="true">←</span>
      <span className="sr-only">יהיה</span>
      <b><Ltr>{fmtMoney(c.to)}</Ltr></b>
    </li>
  );
  return (
    <Shell title="לעדכן מחירים?" sub={<>{why}. {auto.length ? <><Ltr>{auto.length}</Ltr> מחירים מהמחירון ישתנו:</> : 'המחירים מהמחירון לא משתנים.'}</>} onClose={onClose}>
      {auto.length > 0 && <ul className="rpd__list">{auto.map(row)}</ul>}
      {manual.length > 0 && (
        <>
          <label className="rpd__manual">
            <input type="checkbox" checked={withManual} onChange={(e) => setWithManual(e.target.checked)} />
            <span>להחזיר למחירון גם <Ltr>{manual.length}</Ltr> מחירים ידניים</span>
          </label>
          {withManual && <ul className="rpd__list">{manual.map(row)}</ul>}
        </>
      )}
      <div className="udialog__actions">
        <Button variant="primary" icon={<RefreshCw size={16} />} data-autofocus disabled={!chosen.length} onClick={() => onApply(chosen.map((c) => c.key))}>
          {chosen.length ? `עדכן ${chosen.length} מחירים` : 'עדכן מחירים'}
        </Button>
        <Button variant="ghost" onClick={onClose}>השאר את המחירים כמו שהם</Button>
      </div>
    </Shell>
  );
}
