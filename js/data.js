// 載入維護者資料：data/characters.json 與 data/elements_and_paths.json
// 以 import.meta.url 解析路徑，GitHub Pages 根目錄或子路徑皆正確。
export const D = { chars: [], byId: new Map(), elements: [], paths: [], elByName: new Map(), pathByName: new Map(), errors: [] };

export const iconUrl = (rel) => (rel ? new URL('../icons/' + rel, import.meta.url).href : '');

async function fetchJson(rel) {
  const r = await fetch(new URL(rel, import.meta.url), { cache: 'no-cache' }); // 確保維護者更新後立即生效
  if (!r.ok) throw new Error(`${rel} (${r.status})`);
  return r.json();
}

const derive = (chars, key) => [...new Set(chars.map((c) => c[key]).filter(Boolean))].map((name) => ({ name, icon: '', color: '' }));
const validList = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string' && x.name) : []);

export async function loadData() {
  let chars = [];
  try {
    const raw = await fetchJson('../data/characters.json');
    const seen = new Set();
    for (const c of Array.isArray(raw) ? raw : []) {
      const id = Number(c?.id);
      if (!Number.isInteger(id) || seen.has(id)) continue;
      seen.add(id);
      chars.push({ id, name: String(c.name ?? ''), icon: String(c.icon ?? ''), path: String(c.path ?? ''), element: String(c.element ?? ''), rarity: Number.isInteger(Number(c.rarity)) ? Number(c.rarity) : 0 });
    }
  } catch (e) { D.errors.push('角色資料'); console.warn(e); }

  let ep = null;
  try { ep = await fetchJson('../data/elements_and_paths.json'); } catch (e) { D.errors.push('屬性與命途資料'); console.warn(e); }

  D.chars = chars; // 保持 JSON 主鍵順序，不額外排序
  D.byId = new Map(chars.map((c) => [c.id, c]));
  D.elements = validList(ep?.elements); if (!D.elements.length) D.elements = derive(chars, 'element');
  D.paths = validList(ep?.paths); if (!D.paths.length) D.paths = derive(chars, 'path');
  D.elByName = new Map(D.elements.map((x) => [x.name, x]));
  D.pathByName = new Map(D.paths.map((x) => [x.name, x]));
}

/** 查不到時回傳 N/A 佔位物件（紀錄不會被清除、渲染不中斷） */
export const getChar = (id) => D.byId.get(Number(id)) ?? { id, name: 'N/A', icon: '', path: '', element: '', na: true };
