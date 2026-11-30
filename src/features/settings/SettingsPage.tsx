/* הגדרות (מנהל מערכת בלבד): משתמשים · רשימות · ספי התראות */
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { UsersPage } from './UsersPage';
import { ListsPage } from './ListsPage';
import { ThresholdsPage } from './ThresholdsPage';
import { QuoteTermsPage } from './QuoteTermsPage';
import { ErrorsPage } from './ErrorsPage';
import { GoalsPage } from './GoalsPage';
import { HistoryPage } from './HistoryPage';
import { FlagsPage } from './FlagsPage';

export function SettingsPage() {
  const { isAdmin } = useAuth();
  // משתמש רגיל לא רואה את ההגדרות בכלל (והשרת חוסם אותו בכל מקרה)
  if (!isAdmin) return <Navigate to="/today" replace />;
  return (
    <>
      {/* כותרת המסך למעלה, הלשוניות מתחתיה (ההיררכיה הייתה הפוכה) */}
      <p className="settings__title" aria-hidden="true">הגדרות</p>
      <nav className="subnav" aria-label="הגדרות">
        <NavLink to="/settings/users" className={({ isActive }) => (isActive ? 'is-on' : '')}>משתמשים</NavLink>
        <NavLink to="/settings/lists" className={({ isActive }) => (isActive ? 'is-on' : '')}>רשימות</NavLink>
        <NavLink to="/settings/thresholds" className={({ isActive }) => (isActive ? 'is-on' : '')}>ספי התראות</NavLink>
        <NavLink to="/settings/quotes" className={({ isActive }) => (isActive ? 'is-on' : '')}>הצעות מחיר</NavLink>
        <NavLink to="/settings/goals" className={({ isActive }) => (isActive ? 'is-on' : '')}>יעדים</NavLink>
        <NavLink to="/settings/history" className={({ isActive }) => (isActive ? 'is-on' : '')}>נתוני עבר</NavLink>
        <NavLink to="/settings/flags" className={({ isActive }) => (isActive ? 'is-on' : '')}>תצוגה מוקדמת</NavLink>
        <NavLink to="/settings/errors" className={({ isActive }) => (isActive ? 'is-on' : '')}>תקלות</NavLink>
      </nav>
      <div className="settings">
      <Routes>
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="lists" element={<ListsPage />} />
        <Route path="thresholds" element={<ThresholdsPage />} />
        <Route path="quotes" element={<QuoteTermsPage />} />
        <Route path="goals" element={<GoalsPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="flags" element={<FlagsPage />} />
        <Route path="errors" element={<ErrorsPage />} />
      </Routes>
      </div>
    </>
  );
}
