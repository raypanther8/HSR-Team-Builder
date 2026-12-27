// 角色在 icon 下角條的持有狀況顯示規則（畫面與分享圖片共用）
import { ownedLevel, activeTeamSet, activeAccount } from './state.js';
import { D, getChar } from './data.js';
import { sortChars } from './filters.js';

/** kind：'pool'（角色列表，未持有顯示 0）｜'slot'（隊伍槽位、檢視陣容頁、分享圖片，未持有顯示「無」）
 *  持有 → 星魂數（試用角色同時持有時優先顯示星魂）；未持有但為試用角色 → 紅底「試用」；其餘 → 暗色 */
export function charStatus(id, kind = 'slot') {
  const lvl = ownedLevel(id);
  const trial = !!activeTeamSet()?.rules.trial.includes(id);
  if (lvl !== null) return { text: String(lvl), cls: '', lit: true, trial };
  if (trial) return { text: '試用', cls: 'is-trial', lit: true, trial };
  return { text: kind === 'pool' ? '0' : '無', cls: 'is-none', lit: false, trial: false };
}

/** 陣容中用到的角色（不重複）。依角色列表的排序規則（持有 → 常用 → 星級 → 屬性 → id 倒序）；已不在資料庫的 id 排最後 */
export function usedCharacters(set) {
  const ids = [...new Set(set.teams.flatMap((t) => t.slots).filter((v) => v != null))];
  const known = ids.map(getChar).filter((c) => !c.na);
  const order = new Map(D.elements.map((e, i) => [e.name, i]));
  const sorted = sortChars(known, ownedLevel, order, new Set(activeAccount()?.favorites ?? [])).map((c) => c.id);
  return [...sorted, ...ids.filter((id) => getChar(id).na)];
}
