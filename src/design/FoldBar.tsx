/* פס קיפול: קבוצה מקופלת ברוחב מלא ("נסגרו" במסך היום ובלשונית "היום" בהזמנות).
   כחול עדין כדי שייראה לחיץ, עם מונה וסיכום קצר בצד השני. נפתח רק בלחיצה. */
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Ltr } from '../lib/format';
import './FoldBar.css';

export function FoldBar({ open, onToggle, title, count, summary, controls, id }: {
  open: boolean; onToggle: () => void; title: string; count: number; summary?: ReactNode; controls?: string; id?: string;
}) {
  return (
    <button type="button" id={id} className="foldbar" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <ChevronDown size={16} aria-hidden="true" className="foldbar__chev" />
      <span className="foldbar__title">{title}</span>
      <span className="foldbar__n"><Ltr>{count}</Ltr></span>
      {summary && <span className="foldbar__sum">{summary}</span>}
    </button>
  );
}
