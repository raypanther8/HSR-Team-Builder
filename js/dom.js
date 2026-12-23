// DOM 小工具、Toast 與通用對話框
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((k) => k != null));
  return n;
}

export const fieldGroup = (label, input) => el('label', { class: 'field-group' }, el('span', { textContent: label }), input);

let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

/**
 * 通用對話框。actions: [{ label, value, cls?, validate?() }]（最後一顆為主要按鈕，Enter 觸發）
 * 回傳 Promise<被按下按鈕的 value>；按 Esc 回傳 null。
 */
export function modal({ title, body, actions, wide = false, footer = null }) {
  const dlg = $('#modal');
  dlg.classList.toggle('modal-wide', wide);
  $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(...[].concat(body ?? []));
  const bar = $('#modal-actions');
  bar.replaceChildren();
  let result = null;
  const close = (v) => { result = v; dlg.close(); };
  const foot = $('#modal-footer'); // footer：(close) => Node，用於視窗底部的連結等
  foot.replaceChildren(...[footer?.(close)].filter(Boolean));
  actions.forEach((a, i) => {
    const b = el('button', { type: 'button', class: 'btn ' + (a.cls || ''), textContent: a.label });
    if (i === actions.length - 1) b.dataset.primary = '1';
    b.addEventListener('click', () => {
      if (a.run) { a.run(); return; } // run：執行動作但不關閉視窗（用於下載／分享，需保留使用者手勢）
      if (a.validate && !a.validate()) return;
      result = a.value;
      dlg.close();
    });
    bar.append(b);
  });
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(result), { once: true });
    dlg.showModal();
  });
}

$('#modal-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('#modal-actions [data-primary]')?.click();
});

export async function confirmModal(title, message, okLabel = '確定', danger = false) {
  const r = await modal({
    title,
    body: el('p', { textContent: message }),
    actions: [{ label: '取消', value: false }, { label: okLabel, value: true, cls: danger ? 'btn-danger' : 'btn-gold' }],
  });
  return r === true;
}

export function promptModal(title, label, value = '', maxLength = 40) {
  const input = el('input', { class: 'field', type: 'text', value, maxLength });
  return modal({
    title,
    body: fieldGroup(label, input),
    actions: [
      { label: '取消', value: null },
      {
        label: '確定', cls: 'btn-gold',
        validate: () => (input.value.trim() ? true : (input.focus(), false)),
        get value() { return input.value.trim(); },
      },
    ],
  });
}
