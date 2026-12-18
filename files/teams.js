// 編隊規則（純函式，就地修改傳入的 teamSet / team）。
// 回傳 { ok, msg?, noop? }；呼叫端負責儲存與重繪。
import { newId } from './storage.js';

export const makeTeam = (name) => ({ id: newId('t'), name, note: '', slots: [null, null, null, null] });
const ok = (x = {}) => ({ ok: true, ...x });
const fail = (msg) => ({ ok: false, msg });

/** 在「其他隊伍」中尋找角色（僅不重複組合需要） */
function findElsewhere(set, team, id) {
  for (const t of set.teams) {
    if (t === team) continue;
    const index = t.slots.indexOf(id);
    if (index >= 0) return { team: t, index };
  }
  return null;
}

/** 點擊角色池：不在隊→加入空位（滿 4 人提示）；已在隊→移除；不重複組合下自動從他隊移出 */
export function clickCharacter(set, team, id) {
  const i = team.slots.indexOf(id);
  if (i >= 0) { team.slots[i] = null; return ok({ action: 'removed' }); }
  const empty = team.slots.indexOf(null);
  if (empty < 0) return fail('隊伍已滿（最多 4 人）');
  if (!set.allowDuplicate) {
    const o = findElsewhere(set, team, id);
    if (o) o.team.slots[o.index] = null;
  }
  team.slots[empty] = id;
  return ok({ action: 'added' });
}

/** 角色池拖曳到槽位。
 *  - 角色已在同隊：移動／對調（單隊不得重複）
 *  - 不重複組合：空位→加入（先從他隊退出）；有人→與他隊原位置對調，若角色不在任何隊則取代
 *  - 可重複組合：空位→加入；有人→直接取代 */
export function dropFromPool(set, team, index, id) {
  const target = team.slots[index];
  const j = team.slots.indexOf(id);
  if (j === index) return ok({ noop: true });
  if (j >= 0) { team.slots[j] = target; team.slots[index] = id; return ok(); }
  if (!set.allowDuplicate) {
    const o = findElsewhere(set, team, id);
    if (o) o.team.slots[o.index] = target; // target 為 null 時等於清空原位
  }
  team.slots[index] = id;
  return ok();
}

/** 槽位拖曳到槽位。
 *  - 同隊，或不重複組合：兩槽對調（目標為空即移動）
 *  - 可重複組合跨隊：取代目標槽位，來源槽位清空；若目標隊伍已有該角色則拒絕 */
export function moveSlot(set, from, to) {
  const id = from.team.slots[from.index];
  if (id == null) return fail('');
  if (from.team === to.team && from.index === to.index) return ok({ noop: true });
  const target = to.team.slots[to.index];
  if (from.team === to.team || !set.allowDuplicate) {
    from.team.slots[from.index] = target;
    to.team.slots[to.index] = id;
    return ok();
  }
  if (to.team.slots.some((v, k) => v === id && k !== to.index)) return fail('該隊伍已有此角色');
  to.team.slots[to.index] = id;
  from.team.slots[from.index] = null;
  return ok();
}

export const removeSlot = (team, index) => { team.slots[index] = null; return ok(); };
export const clearTeam = (team) => { team.slots = [null, null, null, null]; return ok(); };
