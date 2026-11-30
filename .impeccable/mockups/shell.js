// הדמיה בלבד: תפריט צד v2 משותף לכל המסכים. data-active על <body> קובע את הפריט הפעיל.
(function () {
  const groups = [
    ['עבודה יומית', [
      ['today', 'house', 'היום', '9'],
      ['orders', 'clipboard-list', 'הזמנות'],
      ['ops', 'truck', 'סיכום לתפעול'],
      ['tasks', 'list-checks', 'משימות וחריגים', '4', true],
    ]],
    ['לקוחות ומכירות', [
      ['customers', 'users', 'לקוחות'],
      ['quotes', 'file-text', 'הצעות מחיר', '2', true],
      ['leads', 'target', 'לקוחות פוטנציאליים', '3'],
    ]],
    ['קטלוג', [
      ['menu', 'book-open', 'תפריט ומחירונים'],
      ['branches', 'store', 'סניפים ואשכולות'],
    ]],
    ['ניהול', [
      ['board', 'layout-dashboard', 'בורד'],
      ['reports', 'chart-column', 'דוחות'],
      ['settings', 'settings', 'הגדרות'],
    ]],
  ];
  const active = document.body.dataset.active;
  const nav = groups.map(([g, items]) =>
    `<div class="rail__group">${g}</div>` + items.map(([id, ic, label, n, crit]) =>
      `<a class="nav${id === active ? ' nav--on' : ''}"><i data-lucide="${ic}" class="i i-lg"></i>${label}${n ? `<span class="nav__count${crit ? ' nav__count--crit' : ''}">${n}</span>` : ''}</a>`).join('')).join('');
  const rail = document.querySelector('.rail');
  if (rail) rail.innerHTML = `<div class="rail__logo"><b></b>Domino's CRM</div>${nav}
    <div class="rail__foot"><span class="avatar">א</span><div><div style="color:#fff;font-weight:500">נציג/ה</div><div style="color:var(--navy-muted);font-size:12px">מנהל מערכת</div></div><i data-lucide="log-out" class="i" style="margin-inline-start:auto"></i></div>`;
  const bb = document.querySelector('.bottombar');
  if (bb) bb.innerHTML = [['today', 'house', 'היום'], ['orders', 'clipboard-list', 'הזמנות'], ['customers', 'users', 'לקוחות'], ['quotes', 'file-text', 'הצעות'], ['more', 'menu', 'עוד']]
    .map(([id, ic, l]) => `<a class="${id === active ? 'on' : ''}"><i data-lucide="${ic}" class="i i-lg"></i>${l}</a>`).join('');
  window.addEventListener('load', () => window.lucide && window.lucide.createIcons());
})();
