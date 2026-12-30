// 可輸入文字搜尋的下拉選單：輸入後清單只顯示名稱包含該字串的項目（不分大小寫）。
// root 需包含 <input>、.combo-btn（展開鈕）與 .combo-list（<ul>）。選取項目後呼叫 onPick(項目索引)，並清空輸入框。
import { el } from './dom.js';

export function createCombo(root, { items, onPick, emptyText = '找不到符合的範本' }) {
  const input = root.querySelector('input');
  const btn = root.querySelector('.combo-btn');
  const list = root.querySelector('.combo-list');
  let shown = [];   // 目前顯示的項目：{ label, title, index }
  let active = -1;  // 目前反白的項目（鍵盤操作）

  const setActive = (k) => {
    active = k;
    [...list.children].forEach((li, i) => li.classList.toggle('is-active', i === k));
    list.children[k]?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const pick = (index) => { close(); input.value = ''; onPick(index); };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    shown = items().map((it, index) => ({ ...it, index })).filter((it) => !q || it.label.toLowerCase().includes(q));
    list.replaceChildren(...(shown.length
      ? shown.map((it) => {
        const li = el('li', { class: 'combo-item', textContent: it.label, title: it.title || '' });
        li.setAttribute('role', 'option');
        li.addEventListener('mousedown', (e) => { e.preventDefault(); pick(it.index); }); // mousedown：選取時輸入框不失焦
        return li;
      })
      : [el('li', { class: 'combo-empty', textContent: emptyText })]));
    setActive(shown.length ? 0 : -1);
  };
  const open = () => { render(); list.hidden = false; input.setAttribute('aria-expanded', 'true'); };

  input.addEventListener('focus', open);
  input.addEventListener('click', () => { if (list.hidden) open(); });
  input.addEventListener('input', open); // 輸入文字即時過濾
  btn.addEventListener('mousedown', (e) => { e.preventDefault(); if (list.hidden) { input.focus(); open(); } else close(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) { open(); return; }
      if (shown.length) setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    } else if (e.key === 'Enter') {
      if (!list.hidden && shown[active]) { e.preventDefault(); pick(shown[active].index); }
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.stopPropagation(); close(); } // 只關閉清單，不觸發頁面的 Esc（返回）
    } else if (e.key === 'Tab') close();
  });
  input.addEventListener('blur', close);
}
