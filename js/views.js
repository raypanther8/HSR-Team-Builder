// 渲染層：依狀態重繪主畫面與各覆蓋頁。不處理事件（由 app.js 負責）。
import { S, activeAccount, activeTeamSet, selectedTeam, ownedLevel } from './state.js';
import { D, getChar, iconUrl } from './data.js';
import { applyFilter, sortChars } from './filters.js';
import { $, $$, el } from './dom.js';

/** 僅電腦（精準指標）支援拖曳；手機橫式／觸控只支援點擊 */
export const canDrag = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const cloneTpl = (id) => $(id).content.firstElementChild.cloneNode(true);

// ───── 共用小元件 ─────
function elementBadge(name) {
  if (!name) return null;
  const e = D.elByName.get(name);
  const b = el('span', { class: 'el', dataset: { element: name } });
  if (e?.color) b.style.setProperty('--el', e.color);
  const fallback = () => { b.classList.remove('has-icon'); b.replaceChildren(name.slice(0, 1)); };
  if (e?.icon) {
    b.classList.add('has-icon');
    const img = el('img', { alt: name, draggable: false });
    img.addEventListener('error', fallback, { once: true });
    img.src = iconUrl(e.icon);
    b.append(img);
  } else b.textContent = name.slice(0, 1);
  return b;
}

function bindImg(img, host, ch) {
  img.alt = ch.name;
  host.dataset.name = ch.name;
  host.dataset.rarity = ch.rarity; // 背景色依星級（CSS 以 data-rarity 套用）
  if (!ch.icon) { host.classList.add('is-missing-img'); return; }
  img.addEventListener('error', () => host.classList.add('is-missing-img'), { once: true });
  img.src = iconUrl(ch.icon);
}

function pathBadge(name) {
  const p = D.pathByName.get(name);
  if (!p?.icon) return null; // 無命途圖標：該區域留白
  const img = el('img', { alt: name, draggable: false });
  const b = el('span', { class: 'pth', title: name }, img);
  img.addEventListener('error', () => b.remove(), { once: true });
  img.src = iconUrl(p.icon);
  return b;
}

/** 角色 icon 的角標：左上屬性、左下命途 */
function setBadges(host, ch) {
  $$(':scope > .el, :scope > .pth', host).forEach((n) => n.remove());
  const e = elementBadge(ch.element), p = pathBadge(ch.path);
  if (e) host.append(e);
  if (p) host.append(p);
}

/** 篩選 + 排序（持有優先 → 星級高到低 → 屬性順序 → 同屬性依 characters.json 倒序） */
const visibleChars = (filter) =>
  sortChars(applyFilter(D.chars, filter, ownedLevel), ownedLevel, new Map(D.elements.map((e, i) => [e.name, i])));

/** showLevel：顯示持有狀況（右下角星魂數字；未持有顯示「無」並變暗），用於全編隊頁。角色列表仍維持未持有顯示 0 */
export function fillSlot(slot, id, drag = false, showLevel = false) {
  slot.className = 'slot';
  slot.replaceChildren();
  slot.removeAttribute('title');
  slot.draggable = false;
  if (id == null) return;
  const ch = getChar(id);
  if (ch.na) { // 已不在 characters.json：保留紀錄並標示 N/A
    slot.classList.add('is-na');
    slot.textContent = 'N/A';
    slot.title = `角色 ID ${id} 已不在資料庫中`;
  } else {
    slot.classList.add('is-filled');
    if (ownedLevel(id) === null) slot.classList.add('is-unowned');
    const img = el('img', { class: 'char-img', draggable: false });
    bindImg(img, slot, ch);
    slot.append(img);
    setBadges(slot, ch);
    const lvl = ownedLevel(id);
    if (showLevel) slot.append(el('span', { class: 'char-eid' + (lvl === null ? ' is-none' : ''), textContent: lvl === null ? '無' : String(lvl) })); // 未持有顯示「無」
    slot.title = showLevel ? `${ch.name}（${lvl === null ? '未持有' : `星魂 ${lvl}`}）` : ch.name;
  }
  slot.draggable = drag;
}

// ───── 主畫面 ─────
export function renderHeader() {
  const a = activeAccount();
  $('#acc-name').textContent = a?.name || '尚未建立帳號';
  $('#acc-meta').textContent = a ? `UID ${a.uid} | ${a.server || '—'}` : 'UID — | —';
  const set = activeTeamSet(); // 目前顯示的隊伍組合
  $('#cur-teamset-name').textContent = set ? set.name : '尚未啟用組合';
  $('#teamset-info').title = set ? `目前顯示的隊伍組合：${set.name}（${set.allowDuplicate ? '可重複角色' : '不重複角色'}）` : '尚未啟用任何隊伍組合';
}

export function renderPool() {
  const list = visibleChars(S.ui.filter);
  // 不重複組合：任何隊伍中的角色都標示為「已加入」；可重複組合：僅標示目前選取隊伍中的角色
  const set = activeTeamSet();
  const marked = !set ? [] : set.allowDuplicate ? [selectedTeam()].filter(Boolean) : set.teams;
  const inTeam = new Set(marked.flatMap((t) => t.slots).filter((v) => v != null));
  const drag = canDrag();
  const tpl = $('#tpl-char');
  const frag = document.createDocumentFragment();
  for (const ch of list) {
    const n = tpl.content.firstElementChild.cloneNode(true);
    const lvl = ownedLevel(ch.id);
    n.dataset.id = ch.id;
    n.title = ch.name;
    n.setAttribute('aria-label', ch.name);
    n.classList.toggle('is-owned', lvl !== null);
    n.classList.toggle('in-team', inTeam.has(ch.id));
    $('.char-eid', n).textContent = lvl ?? 0; // 未持有顯示 0
    n.draggable = drag;
    bindImg($('.char-img', n), n, ch);
    setBadges(n, ch);
    frag.append(n);
  }
  $('#char-grid').replaceChildren(frag);
  const empty = $('#pool-empty');
  empty.hidden = list.length > 0;
  empty.textContent = D.chars.length ? '沒有符合條件的角色，請調整搜尋或篩選。' : '無法載入角色資料，請確認 data/characters.json。';
}

export function renderTeams() {
  const set = activeTeamSet();
  const box = $('#team-list');
  if (!set) {
    box.replaceChildren(el('p', { class: 'empty', textContent: '尚未啟用任何隊伍組合，請先到「管理隊伍組合」建立或啟用。' }));
    return;
  }
  const drag = canDrag();
  const frag = document.createDocumentFragment();
  for (const t of set.teams) {
    const n = cloneTpl('#tpl-team');
    n.dataset.teamId = t.id;
    n.classList.toggle('is-selected', t.id === S.ui.selectedTeamId);
    $('.team-name', n).textContent = t.name;
    $$('.slot', n).forEach((s, i) => fillSlot(s, t.slots[i], drag));
    frag.append(n);
  }
  if (!set.teams.length) frag.append(el('p', { class: 'empty', textContent: '尚無隊伍，點擊下方「＋ 新增隊伍」。' }));
  box.replaceChildren(frag);
}

export function renderAll() { renderHeader(); renderPool(); renderTeams(); }

// ───── 篩選列（角色列表與管理持有狀況頁共用，各自獨立的篩選狀態） ─────
const OWNED_ITEMS = [{ name: '持有', value: 'owned' }, { name: '未持有', value: 'unowned' }];

function iconImg(it) {
  const img = el('img', { class: 'opt-icon', alt: '', draggable: false });
  img.addEventListener('error', () => img.remove(), { once: true });
  img.src = iconUrl(it.icon);
  return img;
}

/** 收合時的標題：標籤文字 + 已選項目的 icon（最多 4 個）；無 icon 或超過 4 項時補上數量 */
function updateSummary(box, filter, key, items) {
  const picked = items.filter((it) => filter[key].has(it.value ?? it.name));
  const sum = el('span', { class: 'ms-sum' }, box.dataset.label);
  const withIcon = picked.filter((it) => it.icon);
  withIcon.slice(0, 4).forEach((it) => sum.append(iconImg(it)));
  if (picked.length && (picked.length > 4 || !withIcon.length)) sum.append(` (${picked.length})`);
  $('summary', box).replaceChildren(sum);
  box.classList.toggle('has-value', picked.length > 0);
}

export function buildFilterBar(host, filter, onChange) {
  const text = el('input', { class: 'field', type: 'search', placeholder: '文字搜尋', autocomplete: 'off' });
  text.setAttribute('aria-label', '文字搜尋');
  text.addEventListener('input', () => { filter.text = text.value; onChange(); });
  const rarityItems = [...new Set(D.chars.map((c) => c.rarity).filter((r) => r > 0))].sort((a, b) => b - a)
    .map((r) => ({ name: `${r} 星`, value: r })); // 選項由 characters.json 的 rarity 自動產生
  const groups = [['命途', D.paths, 'paths'], ['屬性', D.elements, 'elements'], ['星級', rarityItems, 'rarities'], ['持有狀況', OWNED_ITEMS, 'owned']];
  const boxes = groups.map(([label, items, key]) => {
    const box = el('details', { class: 'ms', dataset: { label } }, el('summary'), el('div', { class: 'ms-menu' }));
    $('.ms-menu', box).replaceChildren(...items.map((it) => {
      const value = it.value ?? it.name;
      const cb = el('input', { type: 'checkbox', value });
      cb.addEventListener('change', () => {
        filter[key][cb.checked ? 'add' : 'delete'](value);
        updateSummary(box, filter, key, items);
        onChange();
      });
      const label = el('label', {}, cb); // 勾選框 → icon → 文字
      if (it.icon) label.append(iconImg(it));
      label.append(el('span', { textContent: it.name }));
      return label;
    }));
    updateSummary(box, filter, key, items);
    return box;
  });
  host.replaceChildren(text, ...boxes);
}

// ───── 管理持有狀況 ─────
export function updateRosterCard(card) {
  const lvl = ownedLevel(Number(card.dataset.id));
  card.classList.toggle('is-unowned', lvl === null);
  $('.char', card).classList.toggle('is-owned', lvl !== null);
  $('.step-label', card).textContent = lvl === null ? '未持有' : `星魂 ${lvl}`;
  $('[data-action="eidolon-minus"]', card).disabled = lvl === null;
  $('[data-action="eidolon-plus"]', card).disabled = lvl === 6;
}

export function renderRoster() {
  const frag = document.createDocumentFragment();
  const list = visibleChars(S.ui.rosterFilter); // 開啟頁面或調整篩選時才重新排序；按 −/+ 僅就地更新
  for (const ch of list) {
    const n = cloneTpl('#tpl-roster-card');
    n.dataset.id = ch.id;
    $('.roster-name', n).textContent = ch.name;
    bindImg($('.char-img', n), $('.char', n), ch);
    setBadges($('.char', n), ch);
    updateRosterCard(n);
    frag.append(n);
  }
  if (!list.length) frag.append(el('p', { class: 'empty', textContent: D.chars.length ? '沒有符合條件的角色，請調整搜尋或篩選。' : '無法載入角色資料，請確認 data/characters.json。' }));
  $('#roster-grid').replaceChildren(frag);
}

// ───── 管理隊伍組合 ─────
export function renderTeamSets() {
  const a = activeAccount();
  const frag = document.createDocumentFragment();
  for (const ts of a.teamSets) {
    const n = cloneTpl('#tpl-teamset');
    const active = ts.id === a.activeTeamSetId;
    n.dataset.id = ts.id;
    n.classList.toggle('is-active', active);
    $('.ts-name', n).textContent = ts.name;
    $('.ts-rule', n).textContent = ts.allowDuplicate ? '可重複角色' : '不重複角色';
    const ids = ts.teams.flatMap((t) => t.slots).filter((v) => v != null).slice(0, 8);
    $('.ts-avatars', n).replaceChildren(...ids.map((id) => {
      const ch = getChar(id);
      if (ch.na || !ch.icon) return el('span', { class: 'ts-na', textContent: 'N/A', title: ch.na ? `角色 ID ${id} 已不在資料庫中` : ch.name });
      const img = el('img', { alt: ch.name, title: ch.name, draggable: false });
      img.addEventListener('error', () => img.replaceWith(el('span', { class: 'ts-na', textContent: ch.name.slice(0, 2), title: ch.name })), { once: true });
      img.src = iconUrl(ch.icon);
      return img;
    }));
    $('.ts-state', n).hidden = !active;
    n.setAttribute('aria-current', String(active));
    frag.append(n);
  }
  if (!a.teamSets.length) frag.append(el('p', { class: 'empty', textContent: '尚無隊伍組合，請點擊下方按鈕建立。' }));
  $('#teamset-list').replaceChildren(frag);
}

// ───── 管理帳號 ─────
export function renderAccounts() {
  const frag = document.createDocumentFragment();
  for (const uid of Object.keys(S.db.accounts).sort()) { // 依 UID 分組
    const a = S.db.accounts[uid];
    const g = cloneTpl('#tpl-account-group');
    $('.acc-group-title', g).textContent = `UID: ${uid}`;
    const r = cloneTpl('#tpl-account-row');
    const active = uid === S.db.activeUid;
    r.dataset.uid = uid;
    r.classList.toggle('is-active', active);
    $('input', r).checked = S.ui.exportSel.has(uid);
    $('.acc-name', r).textContent = a.name;
    $('.acc-uid', r).textContent = `UID: ${a.uid}`;
    $('.acc-server', r).textContent = a.server || '—';
    r.setAttribute('aria-current', String(active));
    $('.acc-group-rows', g).append(r);
    frag.append(g);
  }
  $('#account-list').replaceChildren(frag);
}

// ───── 隊伍詳細資訊 ─────
export const detailTeam = () => activeTeamSet()?.teams.find((t) => t.id === S.ui.detailTeamId) ?? null;

export function renderDetailSlots() {
  const t = detailTeam();
  const box = $('#detail-slots');
  box.replaceChildren(...[0, 1, 2, 3].map((i) => { const s = el('div', { class: 'slot' }); fillSlot(s, t?.slots[i]); return s; }));
}

/** 回傳 false 表示找不到隊伍（呼叫端應關閉覆蓋頁） */
export function renderDetail() {
  const t = detailTeam();
  if (!t) return false;
  $('#detail-name').value = t.name;
  $('#detail-note').value = t.note;
  renderDetailSlots();
  return true;
}

// ───── 檢視全編隊 ─────
export const overviewSet = () => activeAccount()?.teamSets.find((t) => t.id === S.ui.overviewSetId) ?? null;

/** 回傳 false 表示找不到組合 */
export function renderOverview() {
  const set = overviewSet();
  if (!set) return false;
  $('#overview-title').textContent = `${set.name}・全部隊伍`;
  $('#overview-sub').textContent = `${set.allowDuplicate ? '可重複角色' : '不重複角色'} ・ ${set.teams.length} 支隊伍 ・ 右下角數字為星魂，「無」代表未持有`;
  $('#btn-share').disabled = !set.teams.length;
  const frag = document.createDocumentFragment();
  for (const t of set.teams) {
    const card = el('article', { class: 'team ov-team' },
      el('h3', { class: 'team-name', textContent: t.name }),
      el('div', { class: 'team-slots' }, ...[0, 1, 2, 3].map((i) => { const s = el('div', { class: 'slot' }); fillSlot(s, t.slots[i], false, true); return s; })));
    if (t.note.trim()) card.append(el('p', { class: 'ov-note', textContent: t.note }));
    frag.append(card);
  }
  if (!set.teams.length) frag.append(el('p', { class: 'empty', textContent: '此組合尚無隊伍。' }));
  $('#overview-grid').replaceChildren(frag);
}
