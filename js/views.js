// 渲染層：依狀態重繪主畫面與各覆蓋頁。不處理事件（由 app.js 負責）。
import { S, activeAccount, activeTeamSet, selectedTeam, ownedLevel } from './state.js';
import { D, getChar, iconUrl } from './data.js';
import { applyFilter, sortChars } from './filters.js';
import { charStatus, usedCharacters } from './status.js';
import { isExclusive, isBanned, usageCounts, violation, ruleLabel } from './teams.js';
import { mdToHtml } from './markdown.js';
import { $, $$, el } from './dom.js';

/** 僅電腦（精準指標）支援拖曳；手機橫式／觸控只支援點擊 */
export const canDrag = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const cloneTpl = (id) => $(id).content.firstElementChild.cloneNode(true);

// ───── 角色 icon：矩形，上方圖片（cover 裁切，維持相同長寬比）＋下方黑底橫條（左：命途、屬性；右：持有狀況） ─────
function bindImg(img, host, ch) {
  img.alt = ch.name;
  host.dataset.name = ch.name;
  host.dataset.rarity = ch.rarity; // 背景色依星級（CSS 以 data-rarity 套用）
  if (!ch.icon) { host.classList.add('is-missing-img'); return; }
  img.addEventListener('error', () => host.classList.add('is-missing-img'), { once: true });
  img.src = iconUrl(ch.icon);
}

function pathIcon(name) { // 無圖檔時留白（仍佔位，屬性圖示位置固定）
  const span = el('span', { class: 'bar-ico bar-path' });
  const p = D.pathByName.get(name);
  if (p?.icon) {
    const img = el('img', { alt: name, title: name, draggable: false });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = iconUrl(p.icon);
    span.append(img);
  }
  return span;
}

function elementIcon(name) {
  const span = el('span', { class: 'bar-ico bar-el', title: name });
  if (!name) return span;
  const e = D.elByName.get(name);
  const fallback = () => { span.replaceChildren(name.slice(0, 1)); span.classList.add('is-fallback'); span.style.setProperty('--el', e?.color || '#667'); };
  if (e?.icon) {
    const img = el('img', { alt: name, draggable: false });
    img.addEventListener('error', fallback, { once: true });
    img.src = iconUrl(e.icon);
    span.append(img);
  } else fallback();
  return span;
}

function barFor(ch, st) {
  const bar = el('div', { class: 'char-bar' }, pathIcon(ch.path), elementIcon(ch.element));
  if (st) bar.append(el('span', { class: 'char-eid ' + st.cls, textContent: st.text }));
  return bar;
}

/** 建立角色卡。variant：'pool'＝主畫面角色列表（上下黑色橫幅，st 為持有狀況）｜'plain'＝管理持有狀況頁、角色挑選視窗
 *  （整張圖片，疊加左上屬性、左下命途圖標，不顯示持有狀況） */
export function createCharCard(ch, { tag = 'button', st = null, lit = true, variant = 'pool' } = {}) {
  const n = el(tag, { class: 'char' + (lit ? ' is-owned' : '') });
  if (tag === 'button') n.type = 'button';
  n.dataset.id = ch.id;
  n.title = ch.name;
  n.setAttribute('aria-label', ch.name);
  const img = el('img', { class: 'char-img', draggable: false });
  bindImg(img, n, ch);
  n.append(img);
  if (variant === 'plain') { n.classList.add('is-plain'); n.append(...overlayIcons(ch)); }
  else { n.append(barFor(ch, st)); n.classList.add('has-top'); n.append(el('div', { class: 'char-top' })); } // 圖片上方的黑色橫幅（不覆蓋圖片）
  return n;
}

/** 疊加在圖片上的屬性（左上）與命途（左下）圖標 */
function overlayIcons(ch) {
  const e = elementIcon(ch.element), p = pathIcon(ch.path);
  e.classList.add('ov', 'ov-tl');
  p.classList.add('ov', 'ov-bl');
  return [e, p];
}

/** 上方橫幅的「剩餘次數 n/m」：m＝可用次數上限、n＝剩餘（超出為負值，紅底）；不限次數不顯示 */
function usageText(set, counts, id) {
  if (!set || set.rules.unlimited) return null;
  const limit = set.rules.maxUses, rem = limit - (counts.get(id) ?? 0);
  return el('span', { class: 'use-text' + (rem < 0 ? ' is-over' : ''), textContent: `剩餘次數 ${rem}/${limit}` });
}

function warnBadge(kind) {
  const title = kind === 'ban' ? '不符規則：此角色的屬性或命途被禁用' : '不符規則：超出此角色的使用次數上限';
  const img = el('img', { class: 'warn-badge', alt: '警告', title, draggable: false });
  img.addEventListener('error', () => img.replaceWith(el('span', { class: 'warn-badge is-fallback', title, textContent: '!' })), { once: true });
  img.src = iconUrl('UI/warning.png');
  return img;
}

/** 篩選 + 排序（持有優先 → 常用角色優先 → 星級高到低 → 屬性順序 → 角色 id 倒序） */
const visibleChars = (filter, { bannedLast = false } = {}) => {
  const set = bannedLast ? activeTeamSet() : null; // 僅主畫面角色列表：被目前陣容禁用的角色排最後（優先級最高）；試用角色排序上視為持有
  const trial = new Set(set?.rules.trial ?? []);
  const sortLevel = set ? (id) => ownedLevel(id) ?? (trial.has(id) ? 0 : null) : ownedLevel; // 篩選仍依實際持有狀況
  return sortChars(applyFilter(D.chars, filter, ownedLevel), sortLevel, new Map(D.elements.map((e, i) => [e.name, i])),
    new Set(activeAccount()?.favorites ?? []), (ch) => !!set && isBanned(set, ch));
};

/** 隊伍標題：前方加上依顯示順序排列的編號 */
const teamTitle = (i, name) => [el('span', { class: 'team-no', textContent: `${i + 1}.` }), ' ', name];

/** 隊伍槽位（主畫面、檢視陣容頁、詳細資訊頁共用）：整張圖片，左上屬性、左下命途、右下持有狀況（黑底白字；試用為紅底白字），
 *  右上為警示圖標（不符規則時顯示，其餘為預留空間）。counts 可傳入以避免重複計算 */
export function fillSlot(slot, id, drag = false, counts = null) {
  slot.className = 'slot';
  slot.replaceChildren();
  slot.removeAttribute('title');
  slot.draggable = false;
  if (id == null) return;
  const ch = getChar(id);
  if (ch.na) { // 已不在 characters.json：保留紀錄並標示 N/A
    slot.classList.add('is-na');
    slot.append(el('span', { class: 'na-text', textContent: 'N/A' }));
    slot.title = `角色 ID ${id} 已不在資料庫中`;
  } else {
    const st = charStatus(id, 'slot');
    slot.classList.add('is-filled');
    slot.classList.toggle('is-unlit', !st.lit);
    const img = el('img', { class: 'char-img', draggable: false });
    bindImg(img, slot, ch);
    slot.append(img, ...overlayIcons(ch), el('span', { class: 'ov-status ' + st.cls, textContent: st.text }));
    const lvl = ownedLevel(id);
    slot.title = `${ch.name}（${lvl !== null ? `星魂 ${lvl}` : st.trial ? '試用' : '未持有'}）`;
    const set = activeTeamSet();
    const v = set ? violation(set, id, counts ?? usageCounts(set)) : null;
    if (v) slot.append(warnBadge(v));
  }
  slot.draggable = drag;
}

// ───── 主畫面 ─────
export function renderHeader() {
  const a = activeAccount();
  $('#acc-name').textContent = a?.name || '尚未建立帳號';
  $('#acc-meta').textContent = a ? `UID ${a.uid} | ${a.server || '—'}` : 'UID — | —';
  const set = activeTeamSet(); // 目前顯示的陣容
  $('#cur-teamset-name').textContent = set ? set.name : '尚未啟用陣容';
  $('#teamset-info').title = set ? `目前顯示的陣容：${set.name}（${ruleLabel(set.rules)}）` : '尚未啟用任何陣容';
}

export function renderPool() {
  const list = visibleChars(S.ui.filter, { bannedLast: true });
  const set = activeTeamSet();
  const counts = set ? usageCounts(set) : null;
  // 每角色 1 次的陣容：任何隊伍中的角色都標示為「已加入」；其他規則：僅標示目前選取隊伍中的角色
  const marked = !set ? [] : isExclusive(set) ? set.teams : [selectedTeam()].filter(Boolean);
  const inTeam = new Set(marked.flatMap((t) => t.slots).filter((v) => v != null));
  const favs = new Set(activeAccount()?.favorites ?? []);
  const drag = canDrag();
  const frag = document.createDocumentFragment();
  for (const ch of list) {
    const st = charStatus(ch.id, 'pool');
    const n = createCharCard(ch, { st, lit: st.lit });
    n.classList.toggle('in-team', inTeam.has(ch.id));
    // 不可再放入隊伍（被禁用，或剩餘次數為 0）：圖片區淡化，上下黑色橫幅不受影響
    n.classList.toggle('is-capped', !!set && (isBanned(set, ch) || (!set.rules.unlimited && (counts.get(ch.id) ?? 0) >= set.rules.maxUses)));
    n.draggable = drag;
    const banner = $('.char-top', n);
    if (favs.has(ch.id)) banner.append(el('span', { class: 'fav-badge', title: '常用角色', textContent: '★' })); // 左：常用角色
    const u = usageText(set, counts, ch.id); // 右：剩餘次數 n/m
    if (u) banner.append(u);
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
    box.replaceChildren(el('p', { class: 'empty', textContent: '尚未啟用任何陣容，請先到「管理陣容」建立或啟用。' }));
    return;
  }
  const drag = canDrag();
  const counts = usageCounts(set);
  const frag = document.createDocumentFragment();
  set.teams.forEach((t, i) => {
    const n = cloneTpl('#tpl-team');
    n.dataset.teamId = t.id;
    n.classList.toggle('is-selected', t.id === S.ui.selectedTeamId);
    $('.team-name', n).replaceChildren(...teamTitle(i, t.name));
    $$('.slot', n).forEach((s, k) => fillSlot(s, t.slots[k], drag, counts));
    $('[data-action="team-up"]', n).disabled = i === 0;
    $('[data-action="team-down"]', n).disabled = i === set.teams.length - 1;
    frag.append(n);
  });
  if (!set.teams.length) frag.append(el('p', { class: 'empty', textContent: '尚無隊伍，點擊下方「＋ 新增隊伍」。' }));
  box.replaceChildren(frag);
}

export function renderAll() { renderHeader(); renderPool(); renderTeams(); }

// ───── 篩選列（角色列表、管理持有狀況頁、角色挑選視窗共用，各自獨立的篩選狀態） ─────
const OWNED_ITEMS = [{ name: '持有', value: 'owned' }, { name: '未持有', value: 'unowned' }];

function iconImg(it) {
  const img = el('img', { class: 'opt-icon', alt: '', draggable: false });
  img.addEventListener('error', () => img.remove(), { once: true });
  img.src = iconUrl(it.icon);
  return img;
}

function starIcons(n, label) { // 星級以 icons/UI/star.png 重複 n 次表示；缺圖時退回文字 ★
  const wrap = el('span', { class: 'stars', title: label });
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', label);
  for (let i = 0; i < n; i++) {
    const img = el('img', { class: 'opt-star', alt: '', draggable: false });
    img.addEventListener('error', () => img.replaceWith(el('span', { class: 'star-fb', textContent: '★' })), { once: true });
    img.src = iconUrl('UI/star.png');
    wrap.append(img);
  }
  return wrap;
}

/** 收合時的標題：標籤文字＋已選條件數量，例如「屬性 (3)」 */
function updateSummary(box, filter, key, items) {
  const n = items.filter((it) => filter[key].has(it.value ?? it.name)).length;
  $('summary', box).replaceChildren(el('span', { class: 'ms-sum', textContent: box.dataset.label + (n ? ` (${n})` : '') }));
  box.classList.toggle('has-value', n > 0);
}

export function buildFilterBar(host, filter, onChange, { owned = true } = {}) {
  const text = el('input', { class: 'field', type: 'search', placeholder: '文字搜尋', autocomplete: 'off' });
  text.setAttribute('aria-label', '文字搜尋');
  text.addEventListener('input', () => { filter.text = text.value; onChange(); });
  const rarityItems = [...new Set(D.chars.map((c) => c.rarity).filter((r) => r > 0))].sort((a, b) => b - a)
    .map((r) => ({ name: `${r} 星`, value: r, stars: r })); // 選項由 characters.json 的 rarity 自動產生
  const groups = [['命途', D.paths, 'paths'], ['屬性', D.elements, 'elements'], ['星級', rarityItems, 'rarities'], ...(owned ? [['持有狀況', OWNED_ITEMS, 'owned']] : [])];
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
      const lab = el('label', {}, cb); // 勾選框 → icon → 文字（星級改以星星圖示表示）
      if (it.stars) lab.append(starIcons(it.stars, it.name));
      else { if (it.icon) lab.append(iconImg(it)); lab.append(el('span', { textContent: it.name })); }
      return lab;
    }));
    box.addEventListener('toggle', () => { if (box.open) boxes.forEach((o) => { if (o !== box) o.open = false; }); }); // 同時只開一個選單
    updateSummary(box, filter, key, items);
    return box;
  });
  host.replaceChildren(text, ...boxes);
}

// ───── 管理持有狀況 ─────
export function updateRosterCard(card) {
  const id = Number(card.dataset.id);
  const lvl = ownedLevel(id);
  const fav = !!activeAccount()?.favorites.includes(id);
  card.classList.toggle('is-unowned', lvl === null);
  $('.char', card).classList.toggle('is-owned', lvl !== null); // 此頁依「是否持有」調暗（試用角色不例外）
  $('.step-label', card).textContent = lvl === null ? '未持有' : `星魂 ${lvl}`;
  $('[data-action="eidolon-minus"]', card).disabled = lvl === null;
  $('[data-action="eidolon-plus"]', card).disabled = lvl === 6;
  const fb = $('.fav-btn', card);
  fb.classList.toggle('is-on', fav);
  fb.setAttribute('aria-pressed', String(fav));
  $('.fav-circle', fb).textContent = fav ? '★' : '☆';
  $('.fav-text', fb).textContent = fav ? '常用角色' : '標註為常用角色';
}

export function renderRoster() {
  const frag = document.createDocumentFragment();
  const list = visibleChars(S.ui.rosterFilter); // 開啟頁面或調整篩選時才重新排序；按 −/+ 僅就地更新
  for (const ch of list) {
    const n = cloneTpl('#tpl-roster-card');
    n.dataset.id = ch.id;
    $('.roster-name', n).textContent = ch.name;
    const c = createCharCard(ch, { tag: 'div', lit: false, variant: 'plain' });
    c.classList.add('char-static');
    $('.roster-who', n).prepend(c);
    updateRosterCard(n);
    frag.append(n);
  }
  if (!list.length) frag.append(el('p', { class: 'empty', textContent: D.chars.length ? '沒有符合條件的角色，請調整搜尋或篩選。' : '無法載入角色資料，請確認 data/characters.json。' }));
  $('#roster-grid').replaceChildren(frag);
}

// ───── 管理陣容 ─────
export function renderTeamSets() {
  const a = activeAccount();
  const frag = document.createDocumentFragment();
  for (const ts of a.teamSets) {
    const n = cloneTpl('#tpl-teamset');
    const active = ts.id === a.activeTeamSetId;
    n.dataset.id = ts.id;
    n.classList.toggle('is-active', active);
    $('.ts-name', n).textContent = ts.name;
    $('.ts-rule', n).textContent = ruleLabel(ts.rules);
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
  if (!a.teamSets.length) frag.append(el('p', { class: 'empty', textContent: '尚無陣容，請點擊下方按鈕建立。' }));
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
  const set = activeTeamSet();
  const counts = set ? usageCounts(set) : null;
  $('#detail-slots').replaceChildren(...[0, 1, 2, 3].map((i) => { const s = el('div', { class: 'slot' }); fillSlot(s, t?.slots[i], false, counts); return s; }));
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

// ───── 檢視陣容 ─────
export const overviewSet = () => activeAccount()?.teamSets.find((t) => t.id === S.ui.overviewSetId) ?? null;

/** 回傳 false 表示找不到陣容。由上而下：①用到的角色（含持有狀況）②配隊 */
export function renderOverview() {
  const set = overviewSet();
  if (!set) return false;
  const counts = usageCounts(set);
  $('#overview-title').textContent = `${set.name}・陣容`;
  $('#overview-sub').textContent = `${ruleLabel(set.rules)} ・ ${set.teams.length} 支隊伍 ・ 右下角數字為星魂，「無」代表未持有，紅底「試用」為試用角色`;

  const ids = usedCharacters(set);
  $('#ov-chars-count').textContent = `${ids.length} 名`;
  $('#ov-chars').replaceChildren(...(ids.length
    ? ids.map((id) => { const s = el('div', { class: 'slot' }); fillSlot(s, id, false, counts); return s; })
    : [el('p', { class: 'empty', textContent: '尚未使用任何角色。' })]));

  const frag = document.createDocumentFragment();
  for (const [ti, t] of set.teams.entries()) {
    const card = el('article', { class: 'team ov-team' },
      el('h3', { class: 'team-name' }, ...teamTitle(ti, t.name)),
      el('div', { class: 'team-slots' }, ...[0, 1, 2, 3].map((i) => { const s = el('div', { class: 'slot' }); fillSlot(s, t.slots[i], false, counts); return s; })));
    if (t.note.trim()) card.append(el('p', { class: 'ov-note', textContent: t.note }));
    frag.append(card);
  }
  if (!set.teams.length) frag.append(el('p', { class: 'empty', textContent: '此陣容尚無隊伍。' }));
  $('#overview-grid').replaceChildren(frag);
}

// ───── 陣容規則設定（編輯草稿 S.ui.rulesDraft，按「儲存並套用」才寫回） ─────
export const isRulesDirty = () => !!S.ui.rulesDraft && JSON.stringify(S.ui.rulesDraft) !== S.ui.rulesBase;
export const updateRulesDirty = () => { $('#rules-dirty').hidden = !isRulesDirty(); };

function toggleGrid(sel, items, picked, group) {
  $(sel).replaceChildren(...items.map((it) => {
    const on = picked.includes(it.name);
    const b = el('button', { type: 'button', class: 'toggle-btn' + (on ? ' is-on' : ''), dataset: { action: 'rule-toggle', group, name: it.name } });
    b.setAttribute('aria-pressed', String(on));
    if (it.icon) b.append(iconImg(it)); // 選取後反白，icon 不變
    b.append(el('span', { textContent: it.name }));
    return b;
  }));
}

function chipArea(sel, ids, group) {
  const chips = ids.map((id) => {
    const ch = getChar(id);
    const ico = el('span', { class: 'chip-ico', dataset: { rarity: ch.rarity } });
    if (ch.icon) { const img = el('img', { alt: '', draggable: false }); img.addEventListener('error', () => img.remove(), { once: true }); img.src = iconUrl(ch.icon); ico.append(img); }
    const x = el('button', { type: 'button', class: 'chip-x', textContent: '✕', dataset: { action: 'rule-chip-remove', group, id } });
    x.setAttribute('aria-label', `移除 ${ch.name}`);
    return el('span', { class: 'chip' }, ico, el('span', { textContent: ch.na ? `ID ${id}` : ch.name }), x);
  });
  if (!chips.length) chips.push(el('span', { class: 'chip-empty', textContent: '尚未選擇' }));
  $(sel).replaceChildren(...chips, el('button', { type: 'button', class: 'btn btn-sm', dataset: { action: 'rule-pick', group }, textContent: '＋ 從角色池選擇' }));
}

/** 回傳 false 表示草稿不存在 */
export function renderRules() {
  const d = S.ui.rulesDraft;
  if (!d) return false;
  const r = d.rules;
  $('#rule-name').value = d.name;
  const inp = $('#rule-max');
  inp.type = r.unlimited ? 'text' : 'number';
  inp.value = r.unlimited ? '不限次數' : String(r.maxUses);
  inp.disabled = r.unlimited;
  $('#rule-unlimited').checked = r.unlimited;
  $('[data-action="rule-max-minus"]').disabled = r.unlimited || r.maxUses <= 1;
  $('[data-action="rule-max-plus"]').disabled = r.unlimited;
  toggleGrid('#rule-elements', D.elements, r.bannedElements, 'bannedElements');
  toggleGrid('#rule-paths', D.paths, r.bannedPaths, 'bannedPaths');
  chipArea('#rule-trial', r.trial, 'trial');
  chipArea('#rule-exempt', r.exempt, 'exempt');
  const sel = $('#rule-template');
  sel.replaceChildren(el('option', { value: '', textContent: '選擇範本…' }), ...D.templates.map((t, i) => el('option', { value: String(i), textContent: t.name, title: t.description })));
  updateRulesDirty();
}

// ───── README 顯示（直接於網頁呈現 README.md） ─────
let readmeText = null;
export function renderReadme() {
  const box = $('#readme-body');
  if (readmeText) { box.innerHTML = mdToHtml(readmeText); return; }
  const url = new URL('../README.md', import.meta.url);
  box.textContent = '載入中…';
  fetch(url, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then((t) => { readmeText = t; box.innerHTML = mdToHtml(t); })
    .catch(() => box.replaceChildren(el('p', { textContent: '無法載入 README.md。' }), el('a', { href: url.href, target: '_blank', rel: 'noopener', textContent: '直接開啟 README.md' })));
}
