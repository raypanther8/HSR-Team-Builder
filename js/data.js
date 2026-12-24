// 載入維護者資料：data/characters.json 與 data/elements_and_paths.json
// 以 import.meta.url 解析路徑，GitHub Pages 根目錄或子路徑皆正確。
import { sanitizeRules } from './storage.js';

export const D = { templates: [], chars: [], byId: new Map(), elements: [], paths: [], elByName: new Map(), pathByName: new Map(), errors: [] };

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
  await loadTemplates();
}

/** 查不到時回傳 N/A 佔位物件（紀錄不會被清除、渲染不中斷） */
export const getChar = (id) => D.byId.get(Number(id)) ?? { id, name: 'N/A', icon: '', path: '', element: '', na: true };

// ───── 規則範本：data/rule_template_index.json 列出 data/rule_templates/ 內的檔名（靜態網站無法列舉資料夾），內建兩個基本範本 ─────
const BUILTIN_TEMPLATES = [
  { name: '不重複角色', description: '整個組合中，每個角色只能使用 1 次', rules: sanitizeRules({ maxUses: 1 }) },
  { name: '可重複角色（不限次數）', description: '不同隊伍可使用相同角色（單隊內仍不可重複）', rules: sanitizeRules({ unlimited: true }) },
];

/** 範本一律以主鍵書寫：角色用 id（數字）；屬性／命途用 elements_and_paths.json 的 key（為相容也接受顯示名稱） */
function resolveIds(list, file) {
  return (Array.isArray(list) ? list : []).map((x) => {
    const id = Number(x);
    if (!Number.isInteger(id)) { console.warn(`規則範本 ${file}：角色需使用 id（數字），已略過「${x}」`); return null; }
    if (!D.byId.has(id)) console.warn(`規則範本 ${file}：characters.json 中沒有 id ${id}（仍會保留）`);
    return id;
  }).filter((v) => v !== null);
}

function resolveKeys(list, items, file) {
  const map = new Map(items.flatMap((it) => [[it.key, it.name], [it.name, it.name]]));
  return (Array.isArray(list) ? list : []).map((x) => {
    const name = map.get(String(x));
    if (!name) console.warn(`規則範本 ${file}：找不到 key「${x}」，已略過`);
    return name;
  }).filter(Boolean);
}

export async function loadTemplates() {
  D.templates = [...BUILTIN_TEMPLATES];
  try {
    const idx = await fetchJson('../data/rule_template_index.json');
    for (const file of Array.isArray(idx?.templates) ? idx.templates : []) {
      try {
        const t = await fetchJson('../data/rule_templates/' + encodeURI(file));
        if (!t?.name) throw new Error('缺少 name');
        const r = t.rules ?? {};
        D.templates.push({ name: String(t.name), description: String(t.description ?? ''), file,
          rules: sanitizeRules({ ...r, bannedElements: resolveKeys(r.bannedElements, D.elements, file), bannedPaths: resolveKeys(r.bannedPaths, D.paths, file),
            trial: resolveIds(r.trial, file), exempt: resolveIds(r.exempt, file) }) });
      } catch (e) { console.warn(`規則範本 ${file} 載入失敗`, e); }
    }
  } catch { /* 沒有索引檔時只使用內建範本 */ }
}
