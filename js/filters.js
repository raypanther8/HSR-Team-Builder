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

/** 顯示排序：持有者在前 → 星級高到低 → 依屬性順序（elements_and_paths.json）→ 同屬性依 characters.json 位置倒序 */
export function sortChars(chars, ownedLevel, elementOrder) {
  const pos = new Map(chars.map((c, i) => [c.id, i])); // chars 為依 characters.json 順序過濾後的清單
  const rank = (c) => (elementOrder.has(c.element) ? elementOrder.get(c.element) : Infinity);
  return [...chars].sort((a, b) => {
    const oa = ownedLevel(a.id) === null ? 1 : 0, ob = ownedLevel(b.id) === null ? 1 : 0;
    if (oa !== ob) return oa - ob;
    if (a.rarity !== b.rarity) return b.rarity - a.rarity;
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    return pos.get(b.id) - pos.get(a.id);
  });
}
