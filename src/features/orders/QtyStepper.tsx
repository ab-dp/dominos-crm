/* כמות עם − / + (החלטה 30.11): בכל מקום שכותבים כמה מהמוצר – בבוחר, בהוספה המרוכזת, ב"אחר" וברשימת הפריטים.
   ההקלדה הידנית נשארת (השדה עצמו לא משתנה: אותו aria-label, Enter ושאר האירועים עוברים אליו).
   הכפתורים מחוץ לסדר ה-Tab – במקלדת מקלידים מספר, כמו קודם (בלי קיצורי מקלדת חדשים). */
import type { InputHTMLAttributes } from 'react';
import { Minus, Plus } from 'lucide-react';
import './QtyStepper.css';

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { [k: `data-${string}`]: string | boolean | undefined };

export function QtyStepper({ value, onChange, label, min = 0, compact, inputClassName = '', ...input }: InputProps & {
  value: string;                 // הטקסט בשדה (ספרות בלבד, או ריק)
  onChange: (next: string) => void;
  label: string;                 // ה-aria-label של השדה – גם הבסיס לשמות הכפתורים
  min?: number;                  // "−" לא יורד מתחת (בבוחר 1, בהוספה מרוכזת 0)
  compact?: boolean;             // ברשימת הפריטים – כפתורים צרים
  inputClassName?: string;
}) {
  const n = Number(value.replace(/\D/g, '')) || 0;
  const set = (x: number) => onChange(String(Math.max(min, x)));
  return (
    <span className={`qst ${compact ? 'qst--compact' : ''}`}>
      <button type="button" className="qst__btn" tabIndex={-1} aria-label={`פחות – ${label}`} disabled={n <= min}
        onMouseDown={(e) => e.preventDefault()} onClick={() => set(n - 1)}><Minus size={14} aria-hidden="true" /></button>
      <input {...input} className={`input input--sm input--ltr qst__input ${inputClassName}`} inputMode="numeric" value={value} aria-label={label}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
      <button type="button" className="qst__btn" tabIndex={-1} aria-label={`עוד – ${label}`}
        onMouseDown={(e) => e.preventDefault()} onClick={() => set(n + 1)}><Plus size={14} aria-hidden="true" /></button>
    </span>
  );
}
