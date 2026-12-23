// 編隊規則（純函式，就地修改傳入的 teamSet / team）。
// 回傳 { ok, msg?, noop? }；呼叫端負責儲存與重繪。
import { newId } from './storage.js';
import { getChar } from './data.js';

export const makeTeam = (name) => ({ id: newId('t'), name, note: '', slots: [null, null, null, null] });
const ok = (x = {}) => ({ ok: true, ...x });
const fail = (msg) => ({ ok: false, msg });

// ───── 規則查詢 ─────
/** 每角色只能用 1 次：點擊／拖曳加入時，自動從其他隊伍移出 */
export const isExclusive = (set) => !set.rules.unlimited && set.rules.maxUses <= 1;
export const limitOf = (set) => (set.rules.unlimited ? Infinity : set.rules.maxUses);

export function usageCounts(set) {
  const m = new Map();
  for (const t of set.teams) for (const id of t.slots) if (id != null) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/** 禁用屬性／命途（不受禁用規則束縛的角色除外） */
export function isBanned(set, ch) {
  if (!ch || ch.na) return false;
  const r = set.rules;
  if (r.exempt.includes(ch.id)) return false;
  return r.bannedElements.includes(ch.element) || r.bannedPaths.includes(ch.path);
}

/** 槽位違規：'ban'（禁用）｜'over'（超出使用次數上限）｜null */
export function violation(set, id, counts) {
  const ch = getChar(id);
  if (ch.na) return null;
  if (isBanned(set, ch)) return 'ban';
  if ((counts.get(id) ?? 0) > limitOf(set)) return 'over';
  return null;
}

export function ruleLabel(rules) {
  const base = rules.unlimited ? '不限次數' : rules.maxUses <= 1 ? '不重複角色' : `每角色最多 ${rules.maxUses} 次`;
  const extra = [];
  if (rules.bannedElements.length || rules.bannedPaths.length) extra.push('有禁用規則');
  if (rules.trial.length) extra.push(`試用 ${rules.trial.length} 名`);
  return [base, ...extra].join(' ・ ');
}

/** 由角色池加入新角色前的檢查：禁用規則；有限次數（>1）已達上限 */
function addError(set, id) {
  const ch = getChar(id);
  if (isBanned(set, ch)) return `「${ch.name}」被此組合的禁用規則限制，無法加入`;
  if (!isExclusive(set) && !set.rules.unlimited && (usageCounts(set).get(id) ?? 0) >= set.rules.maxUses)
    return `「${ch.name}」已達使用上限（${set.rules.maxUses} 次）`;
  return null;
}

/** 其他隊伍中的所有出現位置 */
function others(set, team, id) {
  const out = [];
  for (const t of set.teams) if (t !== team) t.slots.forEach((v, index) => { if (v === id) out.push({ team: t, index }); });
  return out;
}

/** 點擊角色池：已在隊→移除；不在隊→加入空位（滿 4 人提示；禁用／達上限提示）；每角色 1 次的組合自動從他隊移出 */
export function clickCharacter(set, team, id) {
  const i = team.slots.indexOf(id);
  if (i >= 0) { team.slots[i] = null; return ok({ action: 'removed' }); }
  const empty = team.slots.indexOf(null);
  if (empty < 0) return fail('隊伍已滿（最多 4 人）');
  const err = addError(set, id);
  if (err) return fail(err);
  if (isExclusive(set)) others(set, team, id).forEach((o) => { o.team.slots[o.index] = null; });
  team.slots[empty] = id;
  return ok({ action: 'added' });
}

/** 角色池拖曳到槽位。
 *  - 角色已在同隊：移動／對調（單隊不得重複）
 *  - 每角色 1 次：空位→加入（先從他隊退出）；有人→與他隊原位置對調，角色不在任何隊則取代
 *  - 其他規則：空位→加入；有人→直接取代 */
export function dropFromPool(set, team, index, id) {
  const target = team.slots[index];
  const j = team.slots.indexOf(id);
  if (j === index) return ok({ noop: true });
  if (j >= 0) { team.slots[j] = target; team.slots[index] = id; return ok(); }
  const err = addError(set, id);
  if (err) return fail(err);
  if (isExclusive(set)) others(set, team, id).forEach((o, k) => { o.team.slots[o.index] = k === 0 ? target : null; });
  team.slots[index] = id;
  return ok();
}

/** 槽位拖曳到槽位。
 *  - 同隊，或每角色 1 次：兩槽對調（目標為空即移動）
 *  - 其他規則跨隊：取代目標槽位，來源槽位清空；目標隊伍已有該角色則拒絕 */
export function moveSlot(set, from, to) {
  const id = from.team.slots[from.index];
  if (id == null) return fail('');
  if (from.team === to.team && from.index === to.index) return ok({ noop: true });
  const target = to.team.slots[to.index];
  if (from.team === to.team || isExclusive(set)) {
    from.team.slots[from.index] = target;
    to.team.slots[to.index] = id;
    return ok();
  }
  if (to.team.slots.some((v, k) => v === id && k !== to.index)) return fail('該隊伍已有此角色');
  to.team.slots[to.index] = id;
  from.team.slots[from.index] = null;
  return ok();
}

/** 調整隊伍順序：delta -1 上移、+1 下移 */
export function moveTeam(set, teamId, delta) {
  const i = set.teams.findIndex((t) => t.id === teamId), j = i + delta;
  if (i < 0 || j < 0 || j >= set.teams.length) return fail('');
  [set.teams[i], set.teams[j]] = [set.teams[j], set.teams[i]];
  return ok();
}

export const removeSlot = (team, index) => { team.slots[index] = null; return ok(); };
export const clearTeam = (team) => { team.slots = [null, null, null, null]; return ok(); };
