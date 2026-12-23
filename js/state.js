// 全域狀態：db 為持久化資料，ui 為僅存在於記憶體的介面狀態
import { load, save } from './storage.js';
import { createFilter } from './filters.js';
import { toast } from './dom.js';

export const S = {
  db: load(),
  ui: {
    overlay: null,           // null | 'roster' | 'teamsets' | 'accounts' | 'detail'
    selectedTeamId: null,    // 目前選取的隊伍（點擊角色時加入／移除的目標）
    detailTeamId: null,
    overviewSetId: null,     // 全編隊頁檢視的隊伍組合
    rulesDraft: null,        // 組合規則設定頁的編輯草稿 { name, rules }
    rulesBase: '',           // 草稿開啟時的 JSON 快照（用來判斷是否有未儲存的變更）
    exportSel: new Set(),    // 管理帳號頁勾選的 UID
    filter: createFilter(),        // 主畫面角色列表篩選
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
