// 角色在 icon 下角條的持有狀況顯示規則（畫面與分享圖片共用）
import { ownedLevel, activeTeamSet } from './state.js';

/** kind：'pool'（角色列表，未持有顯示 0）｜'slot'（隊伍槽位、全編隊頁、分享圖片，未持有顯示「無」）
 *  持有 → 星魂數（試用角色同時持有時優先顯示星魂）；未持有但為試用角色 → 紅底「試用」；其餘 → 暗色 */
export function charStatus(id, kind = 'slot') {
  const lvl = ownedLevel(id);
  const trial = !!activeTeamSet()?.rules.trial.includes(id);
  if (lvl !== null) return { text: String(lvl), cls: '', lit: true, trial };
  if (trial) return { text: '試用', cls: 'is-trial', lit: true, trial };
  return { text: kind === 'pool' ? '0' : '無', cls: 'is-none', lit: false, trial: false };
}
