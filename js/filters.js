// 篩選：文字 AND (命途聯集) AND (屬性聯集) AND (持有狀況聯集)；空白條件視為不加條件
export const createFilter = () => ({ text: '', paths: new Set(), elements: new Set(), owned: new Set() });

/** ownedLevel(id)：回傳星魂數字，未持有回傳 null（見 state.js） */
export function applyFilter(chars, f, ownedLevel) {
  const t = f.text.trim().toLowerCase();
  return chars.filter((c) =>
    (!t || c.name.toLowerCase().includes(t)) &&
    (!f.paths.size || f.paths.has(c.path)) &&
    (!f.elements.size || f.elements.has(c.element)) &&
    (!f.owned.size || f.owned.has(ownedLevel(c.id) === null ? 'unowned' : 'owned')));
}
