// 篩選：文字 AND (命途聯集) AND (屬性聯集) AND (星級聯集) AND (持有狀況聯集)；空白條件視為不加條件
export const createFilter = () => ({ text: '', paths: new Set(), elements: new Set(), rarities: new Set(), owned: new Set() });

/** ownedLevel(id)：回傳星魂數字，未持有回傳 null（見 state.js） */
export function applyFilter(chars, f, ownedLevel) {
  const t = f.text.trim().toLowerCase();
  return chars.filter((c) =>
    (!t || c.name.toLowerCase().includes(t)) &&
    (!f.paths.size || f.paths.has(c.path)) &&
    (!f.elements.size || f.elements.has(c.element)) &&
    (!f.rarities.size || f.rarities.has(c.rarity)) &&
    (!f.owned.size || f.owned.has(ownedLevel(c.id) === null ? 'unowned' : 'owned')));
}

/** 顯示排序：（被禁用者排最後）→ 持有者在前 → 常用角色在前 → 星級高到低 → 屬性順序（elements_and_paths.json）→ 角色 id 倒序
 *  elementOrder：Map(屬性名稱 → 順序)；favs：常用角色 id 的 Set；banned(ch)：是否被目前組合規則禁用（僅主畫面角色列表使用） */
export function sortChars(chars, ownedLevel, elementOrder, favs = new Set(), banned = () => false) {
  const rank = (c) => (elementOrder.has(c.element) ? elementOrder.get(c.element) : Infinity);
  return [...chars].sort((a, b) => {
    const ba = banned(a) ? 1 : 0, bb = banned(b) ? 1 : 0;
    if (ba !== bb) return ba - bb;
    const oa = ownedLevel(a.id) === null ? 1 : 0, ob = ownedLevel(b.id) === null ? 1 : 0;
    if (oa !== ob) return oa - ob;
    const fa = favs.has(a.id) ? 0 : 1, fb = favs.has(b.id) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    if (a.rarity !== b.rarity) return b.rarity - a.rarity;
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    return b.id - a.id;
  });
}
