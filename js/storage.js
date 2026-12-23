// localStorage 持久化、資料驗證（sanitize）與帳號匯出／匯入。純資料層，不碰 DOM。
export const STORAGE_KEY = 'hsr-tb:v1';
export const SCHEMA_VERSION = 1;
const APP_TAG = 'hsr-team-builder';

export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const str = (v) => (v == null ? '' : String(v).trim());

function toCharId(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function sanitizeTeam(raw, i) {
  const seen = new Set();
  const slots = Array.from({ length: 4 }, (_, k) => {
    const id = toCharId(raw?.slots?.[k]);
    if (id === null || seen.has(id)) return null; // 單隊不得重複
    seen.add(id);
    return id;
  });
  return { id: str(raw?.id) || newId('t'), name: str(raw?.name) || `隊伍 ${i + 1}`, note: typeof raw?.note === 'string' ? raw.note : '', slots };
}

export const defaultRules = () => ({ maxUses: 1, unlimited: false, bannedElements: [], bannedPaths: [], trial: [], exempt: [] });
const strList = (v) => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
const idList = (v) => [...new Set((Array.isArray(v) ? v : []).map(toCharId).filter((x) => x !== null))];

/** 規則：maxUses（≥1）、unlimited、禁用屬性／命途（名稱）、試用角色／不受禁用規則束縛的角色（id）。
 *  舊資料只有 allowDuplicate：true → 不限次數，false → 每角色 1 次。 */
export function sanitizeRules(raw, legacyAllowDuplicate = false) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = Math.floor(Number(r.maxUses));
  return {
    maxUses: Number.isFinite(n) && n >= 1 ? Math.min(n, 99) : 1,
    unlimited: raw && typeof raw === 'object' ? r.unlimited === true : legacyAllowDuplicate === true,
    bannedElements: strList(r.bannedElements), bannedPaths: strList(r.bannedPaths),
    trial: idList(r.trial), exempt: idList(r.exempt),
  };
}

function sanitizeTeamSet(raw, i) {
  // 規則可事後修改，隊伍可能暫時不符規則（畫面以警示標示），因此載入時不做跨隊伍去重
  const teams = (Array.isArray(raw?.teams) ? raw.teams : []).map(sanitizeTeam);
  return { id: str(raw?.id) || newId('ts'), name: str(raw?.name) || `組合 ${i + 1}`, rules: sanitizeRules(raw?.rules, raw?.allowDuplicate), teams };
}

/** 驗證持有狀況：{ 角色id: 星魂0~6 }；角色 id 即使已不在 characters.json 也保留 */
export function sanitizeRoster(raw) {
  const roster = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      const id = toCharId(k), lv = Number(v);
      if (id !== null && v !== null && Number.isInteger(lv) && lv >= 0 && lv <= 6) roster[id] = lv;
    }
  }
  return roster;
}

/** 驗證並正規化單一帳號；UID 缺失回傳 null。角色 id 即使已不在 characters.json 也原樣保留。 */
export function sanitizeAccount(raw) {
  const uid = str(raw?.uid);
  if (!uid) return null;
  const roster = sanitizeRoster(raw?.roster);
  const teamSets = (Array.isArray(raw?.teamSets) ? raw.teamSets : []).map(sanitizeTeamSet);
  const active = teamSets.some((t) => t.id === raw?.activeTeamSetId) ? raw.activeTeamSetId : (teamSets[0]?.id ?? null);
  return { uid, name: str(raw?.name) || '未命名帳號', server: str(raw?.server), roster, favorites: idList(raw?.favorites), teamSets, activeTeamSetId: active };
}

export function createAccount({ uid, name, server }) {
  return sanitizeAccount({
    uid, name, server, roster: {},
    teamSets: [{ id: newId('ts'), name: '預設組合', rules: defaultRules(), teams: [] }],
  });
}

const emptyState = () => ({ schemaVersion: SCHEMA_VERSION, activeUid: null, accounts: {} });

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const data = JSON.parse(raw);
    const state = emptyState();
    for (const a of Object.values(data?.accounts ?? {})) {
      const acc = sanitizeAccount(a);
      if (acc) state.accounts[acc.uid] = acc;
    }
    state.activeUid = state.accounts[data?.activeUid] ? data.activeUid : (Object.keys(state.accounts)[0] ?? null);
    return state;
  } catch (err) {
    console.warn('讀取儲存資料失敗，已備份原內容', err);
    try { if (raw) localStorage.setItem(STORAGE_KEY + ':backup', raw); } catch { /* ignore */ }
    return emptyState();
  }
}

export function save(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch { return false; }
}

// ───── 匯出／匯入 ─────
export const exportPayload = (account) => ({ app: APP_TAG, version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), account });

/**
 * 解析匯入檔為「紀錄」陣列。接受 { account } / { accounts: [] } / 裸帳號物件；JSON 無效時 throw。
 * exportedAt（毫秒）取帳號本身或檔案頂層的 exportedAt，缺少或無效視為 0（最舊）。
 * hasRoster：原始檔是否含有 roster 物件（「僅匯入持有狀況」必須有，否則會把持有狀況誤清空）。
 */
export function parseImportRecords(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data?.accounts) ? data.accounts : [data?.account ?? data];
  return list.map((raw) => {
    const t = Date.parse(raw?.exportedAt ?? data?.exportedAt);
    return {
      account: sanitizeAccount(raw),
      exportedAt: Number.isFinite(t) ? t : 0,
      hasRoster: !!raw?.roster && typeof raw.roster === 'object' && !Array.isArray(raw.roster),
    };
  }).filter((r) => r.account);
}

/** 同 UID 有多筆時只留 exportedAt 最新者（時間相同則後面的檔案優先）；結果依 UID 排序 */
export function pickNewest(records) {
  const best = new Map();
  for (const r of records) {
    const cur = best.get(r.account.uid);
    if (!cur || r.exportedAt >= cur.exportedAt) best.set(r.account.uid, r);
  }
  return [...best.values()].sort((x, y) => x.account.uid.localeCompare(y.account.uid));
}

export function downloadJson(filename, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
