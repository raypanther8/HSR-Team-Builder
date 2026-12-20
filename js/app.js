// 進入點：狀態轉換、事件分派、點擊／拖曳編隊、帳號匯出入
import { S, activeAccount, activeTeamSet, selectedTeam, persist } from './state.js';
import { D, loadData } from './data.js';
import { newId, createAccount, exportPayload, parseImportRecords, pickNewest, downloadJson } from './storage.js';
import * as T from './teams.js';
import * as V from './views.js';
import { buildShareImage } from './share.js';
import { $, $$, el, toast, modal, confirmModal, promptModal, fieldGroup } from './dom.js';

const OVERLAYS = {
  roster: ['#ov-roster', V.renderRoster],
  teamsets: ['#ov-teamsets', V.renderTeamSets],
  accounts: ['#ov-accounts', V.renderAccounts],
  detail: ['#ov-detail', V.renderDetail],
  overview: ['#ov-overview', V.renderOverview],
};
const findTeam = (id) => activeTeamSet()?.teams.find((t) => t.id === id) ?? null;
const commit = () => { persist(); V.renderPool(); V.renderTeams(); };

// ───── 模式與覆蓋頁 ─────
function openOverlay(name) {
  const [sel, render] = OVERLAYS[name];
  if (render() === false) return; // 找不到對象時維持目前畫面
  $$('.overlay').forEach((o) => (o.hidden = true));
  S.ui.overlay = name;
  const ov = $(sel);
  ov.hidden = false;
  $('.btn-back', ov).focus();
}

/** 檢視目前啟用組合中的所有隊伍（唯讀、隱藏角色池） */
function openOverview() {
  const set = activeTeamSet();
  if (!set) return toast('尚未啟用任何隊伍組合');
  S.ui.overviewSetId = set.id;
  openOverlay('overview');
}

function closeOverlay() {
  if (S.ui.overlay === 'detail') {
    const t = V.detailTeam();
    if (t && !t.name.trim()) { t.name = '未命名隊伍'; persist(); }
  }
  $$('.overlay').forEach((o) => (o.hidden = true));
  S.ui.overlay = null;
  V.renderAll();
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
  if (!set) { toast('請先建立並啟用一個隊伍組合'); openOverlay('teamsets'); return; }
  const t = T.makeTeam(`隊伍 ${set.teams.length + 1}`);
  set.teams.push(t);
  S.ui.selectedTeamId = t.id; // 新增後自動選取
  persist();
  V.renderAll();
  $('#team-list').lastElementChild?.scrollIntoView({ block: 'nearest' });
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

// ───── 持有狀況 ─────
function changeEidolon(card, d) {
  const id = Number(card.dataset.id), a = activeAccount(), cur = a.roster[id];
  if (d > 0) a.roster[id] = cur === undefined ? 0 : Math.min(6, cur + 1);
  else if (cur !== undefined) { if (cur === 0) delete a.roster[id]; else a.roster[id] = cur - 1; } // 星魂 0 再按 − → 未持有
  persist();
  V.updateRosterCard(card);
}

// ───── 隊伍組合 ─────
async function createTeamSet() {
  const name = el('input', { class: 'field', type: 'text', maxLength: 40, placeholder: '例如：忘卻之庭' });
  const radio = (value, title, desc, checked) =>
    el('label', { class: 'radio-row' }, el('input', { type: 'radio', name: 'dup', value, checked }), el('span', {}, title, el('small', { textContent: desc })));
  const r1 = radio('no', '不重複角色', '所有隊伍中，同一角色只能出現一次', true);
  const r2 = radio('yes', '可重複角色', '不同隊伍可使用相同角色（單隊內仍不可重複）', false);
  const res = await modal({
    title: '建立新隊伍組合',
    body: [fieldGroup('組合名稱', name), el('p', { textContent: '重複規則建立後無法修改。' }), r1, r2],
    actions: [
      { label: '取消', value: null },
      { label: '建立', cls: 'btn-gold', validate: () => (name.value.trim() ? true : (name.focus(), false)),
        get value() { return { name: name.value.trim(), allowDuplicate: $('input', r2).checked }; } },
    ],
  });
  if (!res) return;
  const a = activeAccount();
  const ts = { id: newId('ts'), name: res.name, allowDuplicate: res.allowDuplicate, teams: [] };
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
    const copy = JSON.parse(JSON.stringify(ts));
    copy.id = newId('ts');
    copy.name = `${ts.name}（複製）`;
    copy.teams.forEach((t) => { t.id = newId('t'); });
    a.teamSets.splice(a.teamSets.indexOf(ts) + 1, 0, copy); // 插在原組合後方，不自動啟用
    toast(`已複製為「${copy.name}」`);
  } else if (action === 'ts-rename') {
    const name = await promptModal('編輯組合名稱', '組合名稱', ts.name);
    if (!name) return;
    ts.name = name;
  } else if (action === 'ts-delete') {
    if (!(await confirmModal('刪除隊伍組合', `確定要刪除「${ts.name}」及其中所有隊伍嗎？此動作無法復原。`, '刪除', true))) return;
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
    S.db.activeUid = uid; // 互斥啟用：同步切換持有狀況／隊伍組合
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
 * 匯入（可一次選多個檔案）。
 * mode 'all'：匯入全部資料（覆蓋同 UID 帳號的所有資料）；mode 'roster'：只匯入持有狀況（完全取代 roster，其他資料不動）。
 * 同 UID 多檔時只採用 exportedAt 最新者；每個會覆蓋既有帳號的 UID 都會先跳出確認視窗，取消則略過該 UID。
 * 不自動切換目前啟用的帳號。
 */
async function importFiles(files, mode) {
  const records = [];
  let failed = 0;
  for (const f of files) {
    try {
      const recs = parseImportRecords(await f.text()).filter((r) => mode !== 'roster' || r.hasRoster);
      recs.length ? records.push(...recs) : failed++;
    } catch { failed++; }
  }
  if (!records.length) return toast(mode === 'roster' ? '匯入失敗：檔案中找不到持有狀況（account.roster）' : '匯入失敗：檔案格式不正確或缺少 UID');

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
  if (!added && !overwritten) return toast(`已取消匯入${failed ? `（另有 ${failed} 個檔案失敗）` : ''}`);
  if (mode === 'all') S.ui.selectedTeamId = null;
  persist();
  V.renderAccounts();
  V.renderHeader();
  toast(`匯入${scope}完成：新增 ${added}、覆蓋 ${overwritten}${cancelled ? `、取消 ${cancelled}` : ''}${failed ? `、失敗 ${failed}` : ''}`);
}

// ───── 全編隊：圖片分享 ─────
async function shareOverview() {
  const set = V.overviewSet();
  if (!set?.teams.length) return;
  const btn = $('#btn-share');
  btn.disabled = true;
  btn.textContent = '產生中…';
  let blob;
  try { blob = await buildShareImage(set); }
  catch (err) { console.warn(err); toast('無法產生圖片（角色圖檔可能無法載入）'); return; }
  finally { btn.disabled = false; btn.textContent = '分享圖片'; }

  const filename = `hsr-teams_${set.name.replace(/[\\/:*?"<>|\s]+/g, '_')}.png`;
  const file = new File([blob], filename, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const canShare = !!navigator.canShare?.({ files: [file] });
  const actions = [
    { label: '關閉', value: null },
    { label: '下載圖片', cls: canShare ? '' : 'btn-gold', run() {
      const a = el('a', { href: url, download: filename });
      document.body.append(a); a.click(); a.remove();
    } },
  ];
  if (canShare) actions.push({ label: '分享', cls: 'btn-gold', run() {
    navigator.share({ files: [file], title: set.name }).catch((e) => { if (e.name !== 'AbortError') toast('分享失敗'); });
  } });
  await modal({
    title: '分享圖片', wide: true,
    body: [el('img', { class: 'share-preview', src: url, alt: `${set.name} 全編隊圖片` }), el('p', { textContent: canShare ? '可直接分享，或下載後自行傳送。' : '請下載圖片後自行分享。' })],
    actions,
  });
  URL.revokeObjectURL(url);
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
      else if (a === 'open-accounts') openOverlay('accounts');
      else if (a === 'back') closeOverlay();
      else if (a === 'team-detail') { S.ui.detailTeamId = rowOf('.team').teamId; openOverlay('detail'); }
      else if (a === 'eidolon-minus' || a === 'eidolon-plus') changeEidolon(btn.closest('.roster-card'), a === 'eidolon-plus' ? 1 : -1);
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
    if (e.target.closest('.team-detail')) return;
    const t = e.target.closest('.team');
    if (!t) return;
    S.ui.selectedTeamId = t.dataset.teamId;
    const slot = e.target.closest('.slot'), team = findTeam(t.dataset.teamId);
    const i = slot ? Number(slot.dataset.index) : -1;
    if (team && i >= 0 && team.slots[i] != null) { T.removeSlot(team, i); persist(); } // 點擊隊伍中的角色＝移除
    V.renderTeams();
    V.renderPool();
  });
  $('#btn-share').addEventListener('click', shareOverview);
  $('#teamset-list').addEventListener('keydown', (e) => { // 鍵盤：焦點在橫幅上時 Enter／空白鍵啟用
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('ts-row')) { e.preventDefault(); teamSetAction('ts-activate', e.target.dataset.id); }
  });
  $('#btn-add-team').addEventListener('click', addTeam);
  $('#btn-add-teamset').addEventListener('click', createTeamSet);
  $('#btn-add-account').addEventListener('click', addAccount);
  $('#btn-export').addEventListener('click', exportSelected);
  let importMode = 'all';
  const pickFiles = (mode) => { importMode = mode; $('#import-file').click(); };
  $('#btn-import').addEventListener('click', () => pickFiles('all'));
  $('#btn-import-roster').addEventListener('click', () => pickFiles('roster'));
  $('#import-file').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) await importFiles(files, importMode);
  });
  $('#account-list').addEventListener('change', (e) => {
    const row = e.target.closest('.acc-row');
    if (row) S.ui.exportSel[e.target.checked ? 'add' : 'delete'](row.dataset.uid);
  });

  $$('details.ms').forEach((d) => d.addEventListener('toggle', () => { // 同時只開一個選單
    if (d.open) $$('details.ms[open]').forEach((o) => { if (o !== d) o.open = false; });
  }));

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
    else if (S.ui.overlay) closeOverlay();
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
