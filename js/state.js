// 全域狀態：db 為持久化資料，ui 為僅存在於記憶體的介面狀態
import { load, save } from './storage.js';
import { createFilter } from './filters.js';
import { toast } from './dom.js';

export const S = {
  db: load(),
  ui: {
    mode: 'view',            // 'view' | 'edit'
    overlay: null,           // null | 'roster' | 'teamsets' | 'accounts' | 'detail'
    selectedTeamId: null,    // 編輯模式下選取的隊伍
    detailTeamId: null,
    exportSel: new Set(),    // 管理帳號頁勾選的 UID
    filter: createFilter(),        // 編輯隊伍模式的角色列表篩選
    rosterFilter: createFilter(),  // 管理持有狀況頁的篩選（與角色列表各自獨立）
  },
};

export const activeAccount = () => S.db.accounts[S.db.activeUid] ?? null;
export const activeTeamSet = () => {
  const a = activeAccount();
  return a?.teamSets.find((t) => t.id === a.activeTeamSetId) ?? null;
};
export const selectedTeam = () => activeTeamSet()?.teams.find((t) => t.id === S.ui.selectedTeamId) ?? null;
export const ownedLevel = (id) => activeAccount()?.roster[id] ?? null; // null＝未持有

let warned = false;
export function persist() {
  if (save(S.db)) return true;
  if (!warned) { warned = true; toast('無法寫入瀏覽器儲存空間，變更將在重新整理後消失'); }
  return false;
}
