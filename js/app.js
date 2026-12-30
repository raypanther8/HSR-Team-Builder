// 進入點：狀態轉換、事件分派、點擊／拖曳編隊、陣容規則、帳號匯出入、分享
import { S, activeAccount, activeTeamSet, selectedTeam, ownedLevel, persist } from './state.js';
import { D, loadData } from './data.js';
import { newId, createAccount, exportPayload, parseImportRecords, pickNewest, downloadJson } from './storage.js';
import * as T from './teams.js';
import * as V from './views.js';
import { createFilter, applyFilter, sortChars } from './filters.js';
import { charStatus } from './status.js';
import { buildShareImage, buildShareText } from './share.js';
import { createCombo } from './combo.js';
import { $, $$, el, toast, modal, confirmModal, promptModal, fieldGroup } from './dom.js';

const OVERLAYS = {
  roster: ['#ov-roster', V.renderRoster],
  teamsets: ['#ov-teamsets', V.renderTeamSets],
  accounts: ['#ov-accounts', V.renderAccounts],
  detail: ['#ov-detail', V.renderDetail],
  overview: ['#ov-overview', V.renderOverview],
  rules: ['#ov-rules', V.renderRules],
  readme: ['#ov-readme', V.renderReadme],
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const findTeam = (id) => activeTeamSet()?.teams.find((t) => t.id === id) ?? null;
const commit = () => { persist(); V.renderPool(); V.renderTeams(); };

// ───── 覆蓋頁 ─────
function openOverlay(name) {
  const [sel, render] = OVERLAYS[name];
  if (render() === false) return; // 找不到對象時維持目前畫面
  $$('.overlay').forEach((o) => (o.hidden = true));
  S.ui.overlay = name;
  const ov = $(sel);
  ov.hidden = false;
  $('.btn-back', ov).focus();
}

/** 檢視目前啟用陣容中的所有隊伍（唯讀、隱藏角色池） */
function openOverview() {
  const set = activeTeamSet();
  if (!set) return toast('尚未啟用任何陣容');
  S.ui.overviewSetId = set.id;
  openOverlay('overview');
}

function openRules() {
  const set = activeTeamSet();
  if (!set) return toast('請先建立並啟用一個陣容');
  S.ui.rulesDraft = { name: set.name, rules: clone(set.rules) };
  S.ui.rulesBase = JSON.stringify(S.ui.rulesDraft);
  openOverlay('rules');
}

function closeOverlay() {
  if (S.ui.overlay === 'detail') {
    const t = V.detailTeam();
    if (t && !t.name.trim()) { t.name = '未命名隊伍'; persist(); }
  }
  if (S.ui.overlay === 'rules') S.ui.rulesDraft = null;
  $$('.overlay').forEach((o) => (o.hidden = true));
  S.ui.overlay = null;
  V.renderAll();
}

/** 返回上一頁：規則頁有未儲存變更時先詢問；README 回到管理帳號；其餘回主畫面 */
async function goBack() {
  if (S.ui.overlay === 'rules' && V.isRulesDirty()) {
    const r = await modal({
      title: '規則尚未儲存',
      body: el('p', { class: 'modal-msg', textContent: '當下規則未儲存，是否儲存？' }),
      actions: [
        { label: '取消退出', value: 'stay' },
        { label: '不儲存並退出', value: 'discard', cls: 'btn-danger' },
        { label: '儲存並退出', value: 'save', cls: 'btn-gold' },
      ],
    });
    if (r === 'save') { if (!saveRules()) return; } else if (r !== 'discard') return; // 取消退出（含 Esc）：留在本頁
  }
  if (S.ui.overlay === 'readme') openOverlay('accounts');
  else closeOverlay();
}

// ───── 編隊：點擊 ─────
function onCharClick(id) {
  const team = selectedTeam();
  if (!team) return toast('請先點選右側的一支隊伍');
  const r = T.clickCharacter(activeTeamSet(), team, id);
  if (!r.ok) return toast(r.msg);
  commit();
}

function addTeam() {
  const set = activeTeamSet();
  if (!set) { toast('請先建立並啟用一個陣容'); openOverlay('teamsets'); return; }
  const t = T.makeTeam(`隊伍 ${set.teams.length + 1}`);
  set.teams.push(t);
  S.ui.selectedTeamId = t.id; // 新增後自動選取
  persist();
  V.renderAll();
  $('#team-list').lastElementChild?.scrollIntoView({ block: 'nearest' });
}

/** 上下移動隊伍，並讓該隊伍橫幅盡量維持在畫面中央 */
function moveTeam(teamId, delta) {
  if (!T.moveTeam(activeTeamSet(), teamId, delta).ok) return;
  persist();
  V.renderTeams();
  $(`#team-list [data-team-id="${teamId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ───── 編隊：拖曳（僅電腦；V.canDrag 為 false 時 draggable 皆為 false） ─────
let drag = null, overSlot = null;
const setOver = (slot) => {
  if (overSlot === slot) return;
  overSlot?.classList.remove('is-drop-over');
  overSlot = slot;
  overSlot?.classList.add('is-drop-over');
};
const endDrag = () => { drag = null; setOver(null); $$('.is-dragging').forEach((n) => n.classList.remove('is-dragging')); };

function dropOnSlot(slot) {
  const team = findTeam(slot.closest('.team').dataset.teamId);
  const index = Number(slot.dataset.index);
  const set = activeTeamSet();
  const r = drag.type === 'pool'
    ? T.dropFromPool(set, team, index, drag.id)
    : T.moveSlot(set, { team: findTeam(drag.teamId), index: drag.index }, { team, index });
  if (!r.ok) { if (r.msg) toast(r.msg); } else if (!r.noop) commit();
}

document.addEventListener('dragstart', (e) => {
  if (!V.canDrag()) return;
  const card = e.target.closest?.('#char-grid .char');
  const slot = e.target.closest?.('#team-list .slot');
  if (card) drag = { type: 'pool', id: Number(card.dataset.id) };
  else if (slot) {
    const teamId = slot.closest('.team').dataset.teamId;
    const index = Number(slot.dataset.index);
    const id = findTeam(teamId)?.slots[index];
    if (id == null) return;
    drag = { type: 'slot', teamId, index, id };
  } else return;
  (card || slot).classList.add('is-dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', String(drag.id));
});
document.addEventListener('dragover', (e) => {
  if (!drag) return;
  const slot = e.target.closest?.('#team-list .slot');
  if (slot || (drag.type === 'slot' && e.target.closest?.('.pool-scroll'))) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  setOver(slot ?? null);
});
document.addEventListener('drop', (e) => {
  if (!drag) return;
  const slot = e.target.closest?.('#team-list .slot');
  if (slot) { e.preventDefault(); dropOnSlot(slot); }
  else if (drag.type === 'slot' && e.target.closest?.('.pool-scroll')) { // 把槽位角色拖回角色池＝移除
    e.preventDefault();
    const t = findTeam(drag.teamId);
    if (t) { T.removeSlot(t, drag.index); commit(); }
  }
  endDrag();
});
document.addEventListener('dragend', endDrag);

// ───── 持有狀況、常用角色 ─────
function changeEidolon(card, d) {
  const id = Number(card.dataset.id), a = activeAccount(), cur = a.roster[id];
  if (d > 0) a.roster[id] = cur === undefined ? 0 : Math.min(6, cur + 1);
  else if (cur !== undefined) { if (cur === 0) delete a.roster[id]; else a.roster[id] = cur - 1; } // 星魂 0 再按 − → 未持有
  persist();
  V.updateRosterCard(card);
}

function toggleFavorite(card) {
  const id = Number(card.dataset.id), favs = activeAccount().favorites, i = favs.indexOf(id);
  if (i >= 0) favs.splice(i, 1); else favs.push(id);
  persist();
  V.updateRosterCard(card);
}

// ───── 角色挑選視窗（試用角色、不受禁用規則束縛的角色） ─────
function pickCharacters(title, initial) {
  const sel = new Set(initial);
  const filter = createFilter();
  const host = el('div', { class: 'filters' });
  const count = el('p', { class: 'picker-count' });
  const grid = el('div', { class: 'picker-grid' });
  const order = new Map(D.elements.map((e, i) => [e.name, i]));
  const draw = () => {
    grid.replaceChildren(...sortChars(applyFilter(D.chars, filter, () => null), () => null, order).map((ch) => {
      const n = V.createCharCard(ch, { variant: 'plain' }); // 外觀同管理持有狀況頁：全亮、只顯示命途與屬性
      n.classList.toggle('is-picked', sel.has(ch.id));
      n.addEventListener('click', () => {
        if (sel.has(ch.id)) sel.delete(ch.id); else sel.add(ch.id);
        n.classList.toggle('is-picked', sel.has(ch.id));
        count.textContent = `已選擇 ${sel.size} 名（點擊角色切換選取）`;
      });
      return n;
    }));
    count.textContent = `已選擇 ${sel.size} 名（點擊角色切換選取）`;
  };
  V.buildFilterBar(host, filter, draw, { owned: false }); // 挑選視窗不顯示持有狀況，也沒有持有狀況篩選
  draw();
  return modal({
    title, wide: true, body: [host, count, grid],
    actions: [{ label: '取消', value: null }, { label: '確定', cls: 'btn-gold', get value() { return [...sel]; } }],
  });
}

// ───── 陣容規則設定 ─────
function saveRules() {
  const d = S.ui.rulesDraft, set = activeTeamSet();
  if (!d || !set) return false;
  const name = d.name.trim();
  if (!name) { toast('陣容名稱不可為空'); $('#rule-name').focus(); return false; }
  d.name = name;
  d.rules.maxUses = Math.min(99, Math.max(1, Math.floor(Number(d.rules.maxUses)) || 1));
  set.name = name;
  set.rules = clone(d.rules);
  persist();
  S.ui.rulesBase = JSON.stringify(d);
  V.renderRules();
  toast('已套用規則');
  return true;
}

async function rulesAction(a, btn) {
  const d = S.ui.rulesDraft;
  if (!d) return;
  const r = d.rules;
  if (a === 'rule-max-minus') r.maxUses = Math.max(1, r.maxUses - 1);
  else if (a === 'rule-max-plus') r.maxUses = Math.min(99, r.maxUses + 1);
  else if (a === 'rule-toggle') {
    const arr = r[btn.dataset.group], i = arr.indexOf(btn.dataset.name);
    if (i >= 0) arr.splice(i, 1); else arr.push(btn.dataset.name);
  } else if (a === 'rule-chip-remove') r[btn.dataset.group] = r[btn.dataset.group].filter((x) => x !== Number(btn.dataset.id));
  else if (a === 'rule-pick') {
    const g = btn.dataset.group;
    const res = await pickCharacters(g === 'trial' ? '選擇試用角色' : '選擇不受禁用規則束縛的角色', r[g]);
    if (!res) return;
    r[g] = res;
  } else if (a === 'rules-cancel') {
    if (!V.isRulesDirty()) return toast('沒有需要取消的更動');
    S.ui.rulesDraft = JSON.parse(S.ui.rulesBase);
    toast('已取消更動');
  } else if (a === 'rules-save') { if (saveRules()) closeOverlay(); return; } // 套用並退出：回到編隊主畫面
  V.renderRules();
}

// ───── 陣容 ─────
async function createTeamSet() {
  const name = el('input', { class: 'field', type: 'text', maxLength: 40, placeholder: '例如：忘卻之庭' });
  const sel = el('select', { class: 'field' }, ...D.templates.map((t, i) => el('option', { value: String(i), textContent: t.name })));
  const desc = el('p', { class: 'rule-hint', textContent: D.templates[0]?.description ?? '' });
  sel.addEventListener('change', () => { desc.textContent = D.templates[Number(sel.value)]?.description ?? ''; });
  const res = await modal({
    title: '建立新陣容',
    body: [fieldGroup('陣容名稱', name), fieldGroup('規則範本（建立後可在「陣容規則設定」調整）', sel), desc],
    actions: [
      { label: '取消', value: null },
      { label: '建立', cls: 'btn-gold', validate: () => (name.value.trim() ? true : (name.focus(), false)),
        get value() { return { name: name.value.trim(), tpl: Number(sel.value) }; } },
    ],
  });
  if (!res) return;
  const a = activeAccount();
  const ts = { id: newId('ts'), name: res.name, rules: clone(D.templates[res.tpl].rules), teams: [] };
  a.teamSets.push(ts);
  if (!a.activeTeamSetId) a.activeTeamSetId = ts.id;
  persist();
  V.renderTeamSets();
}

async function teamSetAction(action, id) {
  const a = activeAccount();
  const ts = a.teamSets.find((t) => t.id === id);
  if (!ts) return;
  if (action === 'ts-activate') {
    if (a.activeTeamSetId === id) return;
    a.activeTeamSetId = id; // 互斥啟用：舊的自動退出
    S.ui.selectedTeamId = null;
  } else if (action === 'ts-copy') {
    const copy = clone(ts);
    copy.id = newId('ts');
    copy.name = `${ts.name}（複製）`;
    copy.teams.forEach((t) => { t.id = newId('t'); });
    a.teamSets.splice(a.teamSets.indexOf(ts) + 1, 0, copy); // 插在原陣容後方，不自動啟用
    toast(`已複製為「${copy.name}」`);
  } else if (action === 'ts-rename') {
    const name = await promptModal('編輯陣容名稱', '陣容名稱', ts.name);
    if (!name) return;
    ts.name = name;
  } else if (action === 'ts-delete') {
    if (!(await confirmModal('刪除陣容', `確定要刪除「${ts.name}」及其中所有隊伍嗎？此動作無法復原。`, '刪除', true))) return;
    a.teamSets = a.teamSets.filter((t) => t.id !== id);
    if (a.activeTeamSetId === id) { a.activeTeamSetId = a.teamSets[0]?.id ?? null; S.ui.selectedTeamId = null; }
  }
  persist();
  V.renderTeamSets();
}

// ───── 帳號 ─────
function accountForm(init = {}) {
  const name = el('input', { class: 'field', type: 'text', maxLength: 30, value: init.name ?? '', placeholder: '帳號名稱' });
  const uid = el('input', { class: 'field', type: 'text', inputMode: 'numeric', maxLength: 20, value: init.uid ?? '', placeholder: '例如 800123456' });
  const server = el('input', { class: 'field', type: 'text', maxLength: 30, value: init.server ?? '', placeholder: '例如 TW, HK, MO' });
  const err = el('p', { class: 'form-error' });
  return modal({
    title: init.uid ? '編輯帳號' : '新增帳號',
    body: [fieldGroup('名稱', name), fieldGroup('UID', uid), fieldGroup('伺服器', server), err],
    actions: [
      { label: '取消', value: null },
      { label: '儲存', cls: 'btn-gold',
        validate() {
          const u = uid.value.trim();
          if (!u) { err.textContent = '請輸入 UID'; return false; }
          if (u !== init.uid && S.db.accounts[u]) { err.textContent = '此 UID 已存在'; return false; }
          return true;
        },
        get value() { return { name: name.value.trim() || '未命名帳號', uid: uid.value.trim(), server: server.value.trim() }; } },
    ],
  });
}

async function accountAction(action, uid) {
  const a = S.db.accounts[uid];
  if (!a) return;
  if (action === 'acc-activate') {
    if (S.db.activeUid === uid) return;
    S.db.activeUid = uid; // 互斥啟用：同步切換持有狀況／陣容
    S.ui.selectedTeamId = null;
  } else if (action === 'acc-edit') {
    const res = await accountForm(a);
    if (!res) return;
    Object.assign(a, { name: res.name, server: res.server });
    if (res.uid !== uid) {
      delete S.db.accounts[uid];
      a.uid = res.uid;
      S.db.accounts[res.uid] = a;
      if (S.db.activeUid === uid) S.db.activeUid = res.uid;
      if (S.ui.exportSel.delete(uid)) S.ui.exportSel.add(res.uid);
    }
  } else if (action === 'acc-delete') {
    if (Object.keys(S.db.accounts).length <= 1) return toast('至少需保留一個帳號');
    if (!(await confirmModal('刪除帳號', `確定要刪除「${a.name}」（UID ${a.uid}）的所有資料嗎？建議先匯出備份。`, '刪除', true))) return;
    delete S.db.accounts[uid];
    S.ui.exportSel.delete(uid);
    if (S.db.activeUid === uid) { S.db.activeUid = Object.keys(S.db.accounts).sort()[0]; S.ui.selectedTeamId = null; }
  }
  persist();
  V.renderAccounts();
  V.renderHeader();
}

async function addAccount() {
  const res = await accountForm();
  if (!res) return;
  S.db.accounts[res.uid] = createAccount(res); // 不自動切換啟用帳號
  persist();
  V.renderAccounts();
}

function exportSelected() {
  const list = [...S.ui.exportSel].filter((u) => S.db.accounts[u]);
  if (!list.length) return toast('請先勾選要匯出的帳號');
  list.forEach((uid, i) => setTimeout(() => // 每個 UID 各一份；錯開觸發避免瀏覽器阻擋多檔下載
    downloadJson(`hsr-tb_${uid.replace(/[^\w-]/g, '_')}.json`, exportPayload(S.db.accounts[uid])), i * 350));
  toast(`已匯出 ${list.length} 份 JSON`);
}

/** 覆蓋既有帳號前的確認視窗；回傳 true＝確認、false＝取消 */
async function confirmOverwrite(uid, scope, exportedAt) {
  const body = [el('p', { class: 'modal-msg', textContent: `將覆蓋當前 ${uid} 帳號的${scope}` })];
  if (exportedAt) body.push(el('p', { textContent: `檔案匯出時間：${new Date(exportedAt).toLocaleString('zh-TW')}` }));
  const r = await modal({
    title: '確認匯入',
    body,
    actions: [{ label: '取消', value: false }, { label: '確認覆蓋', value: true, cls: 'btn-danger' }],
  });
  return r === true;
}

/**
 * 匯入。sources：[{ name, text }]（貼上的文字或檔案內容，可多筆）。
 * mode 'all'：覆蓋同 UID 帳號的全部資料；mode 'roster'：只完全取代持有狀況。
 * 同 UID 多筆時只採用 exportedAt 最新者；每個會覆蓋既有帳號的 UID 都會先跳出確認視窗，取消則略過該 UID。不自動切換啟用帳號。
 */
async function importSources(sources, mode) {
  const records = [];
  let failed = 0;
  for (const s of sources) {
    try {
      const recs = parseImportRecords(s.text).filter((r) => mode !== 'roster' || r.hasRoster);
      recs.length ? records.push(...recs) : failed++;
    } catch { failed++; }
  }
  if (!records.length) return toast(mode === 'roster' ? '匯入失敗：找不到持有狀況（account.roster），請確認內容為匯出的 JSON 格式' : '匯入失敗：內容格式不正確或缺少 UID');

  const scope = mode === 'roster' ? '持有狀況' : '全部資料';
  let added = 0, overwritten = 0, cancelled = 0;
  for (const r of pickNewest(records)) {
    const uid = r.account.uid;
    const cur = S.db.accounts[uid];
    if (cur && !(await confirmOverwrite(uid, scope, r.exportedAt))) { cancelled++; continue; }
    if (mode === 'roster') {
      if (cur) cur.roster = r.account.roster; // 完全取代
      else { const acc = createAccount(r.account); acc.roster = r.account.roster; S.db.accounts[uid] = acc; } // 該 UID 尚無帳號：建立僅含持有狀況的新帳號
    } else {
      S.db.accounts[uid] = r.account;
    }
    cur ? overwritten++ : added++;
  }
  if (!added && !overwritten) return toast(`已取消匯入${failed ? `（另有 ${failed} 筆失敗）` : ''}`);
  if (mode === 'all') S.ui.selectedTeamId = null;
  persist();
  V.renderAccounts();
  V.renderHeader();
  toast(`匯入${scope}完成：新增 ${added}、覆蓋 ${overwritten}${cancelled ? `、取消 ${cancelled}` : ''}${failed ? `、失敗 ${failed}` : ''}`);
}

/** 匯入視窗：上方貼上文字、下方選擇檔案（可多選）、右下角「取消／匯入」、底部連到使用說明 */
async function openImport(mode) {
  const ta = el('textarea', { class: 'field import-text', placeholder: '在此貼上匯出的 JSON 文字…', spellcheck: false });
  const input = el('input', { type: 'file', accept: 'application/json,.json', multiple: true, hidden: true });
  const hint = el('span', { textContent: '點擊選擇 JSON 檔案（可多選）' });
  input.addEventListener('change', () => {
    const names = [...input.files].map((f) => f.name);
    hint.textContent = names.length ? `已選擇 ${names.length} 個檔案：${names.join('、')}` : '點擊選擇 JSON 檔案（可多選）';
  });
  const err = el('p', { class: 'form-error' });
  const res = await modal({
    title: mode === 'roster' ? '只匯入持有狀況' : '匯入 JSON（全部資料）',
    wide: true,
    body: [
      el('p', { textContent: mode === 'roster' ? '只讀取內容中的持有狀況，完全取代同 UID 帳號的持有狀況。' : '覆蓋同 UID 帳號的全部資料。可貼上文字、選擇檔案，或兩者並用；同 UID 時採匯出時間較新者。' }),
      ta, el('label', { class: 'file-banner' }, input, hint), err,
    ],
    actions: [
      { label: '取消', value: null },
      { label: '匯入', cls: 'btn-gold',
        validate() { if (ta.value.trim() || input.files.length) return true; err.textContent = '請貼上文字或選擇檔案'; return false; },
        get value() { return { text: ta.value.trim(), files: [...input.files] }; } },
    ],
    footer: (close) => el('a', { href: '#', textContent: '查看使用說明（匯入格式、請 AI 協助產生持有狀況檔案）', onclick: (e) => { e.preventDefault(); close('readme'); } }),
  });
  if (!res) return;
  if (res === 'readme') return openOverlay('readme');
  const sources = [];
  if (res.text) sources.push({ name: '貼上文字', text: res.text });
  for (const f of res.files) { try { sources.push({ name: f.name, text: await f.text() }); } catch { /* 讀取失敗的檔案略過 */ } }
  await importSources(sources, mode);
}

// ───── 檢視陣容：圖片與文字分享 ─────
async function copyText(text, ta) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 改用舊式複製 */ }
  try { ta.select(); return document.execCommand('copy'); } catch { return false; }
}

const SHARE_PARTS = { chars: '用到的角色', teams: '配隊', all: '全部' };

/** 分享視窗（獨立於檢視陣容頁）：下拉選單選擇分享內容 → 第一區塊／第二區塊／整個頁面內容 */
async function openShare() {
  const set = activeTeamSet();
  if (!set) return toast('尚未啟用任何陣容');
  if (!set.teams.length) return toast('此陣容尚無隊伍，無法分享');
  const sel = el('select', { class: 'field', 'aria-label': '分享內容' },
    el('option', { value: 'chars', textContent: '第一區塊：用到的角色' }),
    el('option', { value: 'teams', textContent: '第二區塊：配隊' }),
    el('option', { value: 'all', textContent: '整個頁面內容' }));
  sel.value = 'all';
  const img = el('img', { class: 'share-preview', alt: '分享圖片預覽' });
  const ta = el('textarea', { class: 'field share-text', readOnly: true });
  const cur = { url: null, file: null, token: 0 };
  const canShare = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] }));

  const refresh = async () => { // 依選擇的內容重新產生圖片與文字；以 token 避免舊結果覆蓋新結果
    const my = ++cur.token, part = sel.value;
    ta.value = buildShareText(set, part);
    img.classList.add('is-loading');
    try {
      const blob = await buildShareImage(set, part);
      if (my !== cur.token) return;
      if (cur.url) URL.revokeObjectURL(cur.url);
      cur.url = URL.createObjectURL(blob);
      cur.file = new File([blob], `hsr-teams_${set.name.replace(/[\\/:*?"<>|\s]+/g, '_')}_${SHARE_PARTS[part]}.png`, { type: 'image/png' });
      img.src = cur.url;
      img.classList.remove('is-loading');
    } catch (err) { if (my === cur.token) { console.warn(err); toast('無法產生圖片（角色圖檔可能無法載入）'); } }
  };
  sel.addEventListener('change', refresh);

  const actions = [
    { label: '關閉', value: null },
    { label: '複製文字', run: async () => toast((await copyText(ta.value, ta)) ? '已複製文字' : '無法自動複製，請手動選取文字') },
    { label: '下載圖片', cls: canShare ? '' : 'btn-gold', run() {
      if (!cur.url) return toast('圖片尚在產生中');
      const a = el('a', { href: cur.url, download: cur.file.name });
      document.body.append(a); a.click(); a.remove();
    } },
  ];
  if (canShare) actions.push({ label: '分享', cls: 'btn-gold', run() {
    if (!cur.file) return toast('圖片尚在產生中');
    navigator.share({ files: [cur.file], title: set.name }).catch((e) => { if (e.name !== 'AbortError') toast('分享失敗'); });
  } });
  const done = modal({
    title: '分享陣容', wide: true,
    body: [fieldGroup('分享內容', sel), img, el('p', { textContent: '文字（可複製後貼到聊天室或社群）：' }), ta],
    actions,
  });
  refresh();
  await done;
  cur.token++;
  if (cur.url) URL.revokeObjectURL(cur.url);
}

// ───── 事件綁定 ─────
function bindEvents() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (btn) {
      const a = btn.dataset.action;
      const rowOf = (s) => btn.closest(s)?.dataset;
      if (a === 'open-roster') openOverlay('roster');
      else if (a === 'open-teamsets') openOverlay('teamsets');
      else if (a === 'open-overview') openOverview();
      else if (a === 'open-share') openShare();
      else if (a === 'open-accounts') openOverlay('accounts');
      else if (a === 'open-rules') openRules();
      else if (a === 'back') goBack();
      else if (a === 'team-detail') { S.ui.detailTeamId = rowOf('.team').teamId; openOverlay('detail'); }
      else if (a === 'team-up' || a === 'team-down') moveTeam(rowOf('.team').teamId, a === 'team-up' ? -1 : 1);
      else if (a === 'eidolon-minus' || a === 'eidolon-plus') changeEidolon(btn.closest('.roster-card'), a === 'eidolon-plus' ? 1 : -1);
      else if (a === 'fav-toggle') toggleFavorite(btn.closest('.roster-card'));
      else if (a.startsWith('rule')) rulesAction(a, btn);
      else if (a.startsWith('ts-')) teamSetAction(a, rowOf('.ts-row').id);
      else if (a.startsWith('acc-')) accountAction(a, rowOf('.acc-row').uid);
    } else {
      // 點擊橫幅即啟用（排除勾選框與按鈕）
      const row = e.target.closest('.ts-row, .acc-row');
      if (row && !e.target.closest('input, label, button')) {
        if (row.classList.contains('ts-row')) teamSetAction('ts-activate', row.dataset.id);
        else accountAction('acc-activate', row.dataset.uid);
      }
    }
    $$('details.ms[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); // 點外部關閉多選選單
  });

  $('#char-grid').addEventListener('click', (e) => {
    const c = e.target.closest('.char');
    if (c) onCharClick(Number(c.dataset.id));
  });
  $('#team-list').addEventListener('click', (e) => {
    if (e.target.closest('.team-detail, .team-move')) return;
    const t = e.target.closest('.team');
    if (!t) return;
    S.ui.selectedTeamId = t.dataset.teamId;
    const slot = e.target.closest('.slot'), team = findTeam(t.dataset.teamId);
    const i = slot ? Number(slot.dataset.index) : -1;
    if (team && i >= 0 && team.slots[i] != null) { T.removeSlot(team, i); persist(); } // 點擊隊伍中的角色＝移除
    V.renderTeams();
    V.renderPool();
  });
  $('#teamset-list').addEventListener('keydown', (e) => { // 鍵盤：焦點在橫幅上時 Enter／空白鍵啟用
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('ts-row')) { e.preventDefault(); teamSetAction('ts-activate', e.target.dataset.id); }
  });
  $('#btn-add-team').addEventListener('click', addTeam);
  $('#btn-add-teamset').addEventListener('click', createTeamSet);
  $('#btn-add-account').addEventListener('click', addAccount);
  $('#btn-export').addEventListener('click', exportSelected);
  $('#btn-import').addEventListener('click', () => openImport('all'));
  $('#btn-import-roster').addEventListener('click', () => openImport('roster'));
  $('#account-list').addEventListener('change', (e) => {
    const row = e.target.closest('.acc-row');
    if (row) S.ui.exportSel[e.target.checked ? 'add' : 'delete'](row.dataset.uid);
  });

  // 陣容規則設定：文字與數字輸入即時寫入草稿（不重繪以免失焦）
  $('#rule-name').addEventListener('input', (e) => { if (S.ui.rulesDraft) { S.ui.rulesDraft.name = e.target.value; V.updateRulesDirty(); } });
  $('#rule-max').addEventListener('input', (e) => {
    const n = Math.floor(Number(e.target.value));
    if (S.ui.rulesDraft && n >= 1) { S.ui.rulesDraft.rules.maxUses = Math.min(99, n); V.updateRulesDirty(); }
  });
  $('#rule-max').addEventListener('change', () => V.renderRules());
  $('#rule-unlimited').addEventListener('change', (e) => { if (S.ui.rulesDraft) { S.ui.rulesDraft.rules.unlimited = e.target.checked; V.renderRules(); } });
  createCombo($('#rule-template-combo'), { // 範本：下拉選擇或輸入文字搜尋；選擇即套用，規則與陣容名稱都改為範本內容（尚未儲存）
    items: () => D.templates.map((t) => ({ label: t.name, title: t.description })),
    onPick: (i) => {
      const t = D.templates[i];
      if (!t || !S.ui.rulesDraft) return;
      S.ui.rulesDraft.rules = clone(t.rules);
      S.ui.rulesDraft.name = t.name;
      V.renderRules();
      toast('已套用範本');
    },
  });

  // 隊伍詳細資訊
  $('#detail-name').addEventListener('input', (e) => { const t = V.detailTeam(); if (t) { t.name = e.target.value; persist(); } });
  $('#detail-name').addEventListener('blur', (e) => {
    const t = V.detailTeam();
    if (!t) return;
    t.name = e.target.value.trim() || '未命名隊伍';
    e.target.value = t.name;
    persist();
  });
  $('#detail-note').addEventListener('input', (e) => { const t = V.detailTeam(); if (t) { t.note = e.target.value; persist(); } });
  $('#btn-clear-team').addEventListener('click', async () => {
    const t = V.detailTeam();
    if (t && await confirmModal('清空隊伍', `確定要清空「${t.name}」的所有角色嗎？`, '清空')) { T.clearTeam(t); persist(); V.renderDetailSlots(); }
  });
  $('#btn-delete-team').addEventListener('click', async () => {
    const t = V.detailTeam(), set = activeTeamSet();
    if (!t || !(await confirmModal('刪除隊伍', `確定要刪除「${t.name}」嗎？此動作無法復原。`, '刪除', true))) return;
    set.teams = set.teams.filter((x) => x.id !== t.id);
    if (S.ui.selectedTeamId === t.id) S.ui.selectedTeamId = null;
    persist();
    closeOverlay();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('#modal').open) return;
    const menus = $$('details.ms[open]');
    if (menus.length) menus.forEach((d) => (d.open = false));
    else if (S.ui.overlay) goBack();
  });
  matchMedia('(hover: hover) and (pointer: fine)').addEventListener('change', () => V.renderAll()); // 裝置能力改變時更新拖曳狀態
}

// ───── 啟動 ─────
function ensureAccount() {
  if (!Object.keys(S.db.accounts).length) {
    const a = createAccount({ uid: '000000000', name: '我的帳號', server: '未設定' });
    S.db.accounts[a.uid] = a;
    S.db.activeUid = a.uid;
    persist();
  } else if (!S.db.accounts[S.db.activeUid]) {
    S.db.activeUid = Object.keys(S.db.accounts).sort()[0];
    persist();
  }
}

async function init() {
  ensureAccount();
  await loadData();
  if (D.errors.length) toast(`無法載入：${D.errors.join('、')}（請確認 data/ 資料夾，並以 HTTP 伺服器開啟）`);
  V.buildFilterBar($('#pool-filters'), S.ui.filter, () => V.renderPool());
  V.buildFilterBar($('#roster-filters'), S.ui.rosterFilter, () => V.renderRoster());
  bindEvents();
  V.renderAll();
}
init();
