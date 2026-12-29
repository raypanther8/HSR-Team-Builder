// 將陣容繪製成 PNG 圖片（Canvas 2D），並產生可複製的文字。圖檔與網站同源（icons/），畫布不會被汙染。
import { D, getChar, iconUrl } from './data.js';
import { ownedLevel } from './state.js';
import { charStatus, usedCharacters } from './status.js';
import { ruleLabel } from './teams.js';

const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
const SW = 112, SH = 134, GAP = 12, PAD = 20, NAME_H = 40;   // 槽位：矩形，整張圖片（圖標疊加其上）
const CARD_W = PAD * 2 + SW * 4 + GAP * 3;                              // 524
const CARD_H = PAD + NAME_H + SH + PAD;                                 // 214
const OUT = 40, COL_GAP = 24, ROW_GAP = 20, HEAD_H = 120, BANNER_H = 44, SEC_GAP = 24;
const GOLD = 'rgba(230,198,127,.55)';

const cache = new Map();
function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url)) {
    cache.set(url, new Promise((res) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => res(i);
      i.onerror = () => res(null); // 缺圖不中斷：改畫文字／色塊
      i.src = url;
    }));
  }
  return cache.get(url);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function background(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d1a40');
  g.addColorStop(1, '#04060f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  let seed = 7; // 固定種子的星點，每次輸出一致
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < Math.floor((W * H) / 9000); i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.55})`;
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  rr(ctx, 14, 14, W - 28, H - 28, 18);
  ctx.stroke();
}

function drawSlot(ctx, x, y, id, im) {
  if (id == null) {
    ctx.fillStyle = 'rgba(4,8,24,.55)';
    rr(ctx, x, y, SW, SH, 10); ctx.fill();
    ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(230,198,127,.35)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  const ch = getChar(id);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (ch.na) {
    ctx.fillStyle = '#1b2142'; rr(ctx, x, y, SW, SH, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#9ba8c8'; ctx.font = `700 20px ${FONT}`; ctx.fillText('N/A', x + SW / 2, y + SH / 2);
    return;
  }
  const st = charStatus(id, 'slot');
  ctx.save();
  rr(ctx, x, y, SW, SH, 10); ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + SW, y + SH);
  if (ch.rarity === 4) { g.addColorStop(0, '#a67ee0'); g.addColorStop(1, '#5a3a9a'); } // 4 星紫色
  else { g.addColorStop(0, '#c3a064'); g.addColorStop(1, '#6d5030'); }                 // 5 星金色
  ctx.fillStyle = g; ctx.fillRect(x, y, SW, SH);
  if (im.char) drawCover(ctx, im.char, x, y, SW, SH); // 長寬比不同時以 cover 裁切，維持相同比例
  else { ctx.fillStyle = '#fff'; ctx.font = `600 18px ${FONT}`; ctx.fillText(fit(ctx, ch.name, SW - 12), x + SW / 2, y + SH / 2); }
  if (!st.lit) { ctx.fillStyle = 'rgba(4,6,20,.6)'; ctx.fillRect(x, y, SW, SH); } // 未持有（且非試用）：變暗
  ctx.restore();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, x, y, SW, SH, 10); ctx.stroke();

  // 疊加圖標：左上屬性、左下命途（無圖則留白）、右下持有狀況（黑底白字；試用紅底白字）
  const ico = 26, box = ico + 6; // 黑底圓角方框襯在圖標後方（與畫面一致）
  const backing = (bx, by) => { ctx.fillStyle = '#000'; rr(ctx, bx, by, box, box, 6); ctx.fill(); };
  if (im.element) { backing(x + 3, y + 3); ctx.drawImage(im.element, x + 6, y + 6, ico, ico); }
  else if (ch.element) {
    ctx.fillStyle = D.elByName.get(ch.element)?.color || '#667'; ctx.beginPath(); ctx.arc(x + 3 + box / 2, y + 3 + box / 2, box / 2 - 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 15px ${FONT}`; ctx.fillText(ch.element.slice(0, 1), x + 3 + box / 2, y + 4 + box / 2);
  }
  if (im.path) { backing(x + 3, y + SH - 3 - box); ctx.drawImage(im.path, x + 6, y + SH - 6 - ico, ico, ico); } // 命途無圖則留白
  ctx.font = `700 15px ${FONT}`;
  const w = Math.max(24, ctx.measureText(st.text).width + 12), h = 22;
  ctx.fillStyle = st.cls === 'is-trial' ? '#d93a3a' : '#000';
  rr(ctx, x + SW - 5 - w, y + SH - 5 - h, w, h, 4); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(st.text, x + SW - 5 - w / 2, y + SH - 5 - h / 2 + 1);
}

/** 回傳 PNG Blob。part：'chars'＝第一區塊（用到的角色）｜'teams'＝第二區塊（配隊）｜'all'＝整個頁面內容 */
export async function buildShareImage(set, part = 'all') {
  const teams = set.teams;
  const showChars = part !== 'teams', showTeams = part !== 'chars';
  const cols = showChars || teams.length > 1 ? 2 : 1;
  const W = OUT * 2 + cols * CARD_W + (cols - 1) * COL_GAP;

  // 版面：標題 → ①用到的角色（頂端橫幅附數量）→ ②配隊
  const charIds = showChars ? usedCharacters(set) : [];
  const perRow = Math.max(1, Math.floor((W - OUT * 2 - PAD * 2 + GAP) / (SW + GAP)));
  const charRows = Math.max(1, Math.ceil(charIds.length / perRow));
  const charsH = BANNER_H + PAD + charRows * SH + (charRows - 1) * GAP + PAD;
  const teamRows = Math.ceil(teams.length / cols);
  const teamsH = teamRows * CARD_H + Math.max(0, teamRows - 1) * ROW_GAP;
  let y = HEAD_H;
  const charsY = y;
  if (showChars) y += charsH + (showTeams ? SEC_GAP : 0);
  const teamsY = y;
  if (showTeams) y += teamsH;
  const H = y + OUT;
  const scale = Math.min(2, Math.sqrt(14e6 / (W * H))); // 控制總像素，避免超過瀏覽器畫布上限

  const ids = [...new Set([...charIds, ...(showTeams ? teams.flatMap((t) => t.slots) : [])].filter((v) => v != null))];
  const imgs = new Map();
  await Promise.all(ids.map(async (id) => {
    const ch = getChar(id);
    const [c, e, p] = await Promise.all([
      loadImage(ch.na ? '' : iconUrl(ch.icon)),
      loadImage(iconUrl(D.elByName.get(ch.element)?.icon)),
      loadImage(iconUrl(D.pathByName.get(ch.path)?.icon)),
    ]);
    imgs.set(id, { char: c, element: e, path: p });
  }));

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(W * scale);
  canvas.height = Math.floor(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  background(ctx, W, H);

  // 標題
  const info = [ruleLabel(set.rules)];
  if (showChars) info.push(`用到的角色 ${charIds.length} 名`);
  if (showTeams) info.push(`${teams.length} 支隊伍`);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = '#eaedf7'; ctx.font = `700 40px ${FONT}`;
  ctx.fillText(fit(ctx, set.name, W - OUT * 2), OUT, 68);
  ctx.fillStyle = '#e6c67f'; ctx.font = `400 20px ${FONT}`;
  ctx.fillText(fit(ctx, info.join(' ・ '), W - OUT * 2 - 240), OUT, 102);
  ctx.textAlign = 'right'; ctx.fillStyle = '#9ba8c8'; ctx.font = `400 16px ${FONT}`;
  ctx.fillText('星鐵編隊器 HSR Team Builder', W - OUT, 102);
  ctx.fillText('右下角數字為星魂，「無」代表未持有，紅底「試用」為試用角色', W - OUT, 76);

  // ① 用到的角色
  if (showChars) {
    const pw = W - OUT * 2;
    ctx.save();
    rr(ctx, OUT, charsY, pw, charsH, 14); ctx.clip();
    ctx.fillStyle = 'rgba(14,28,66,.92)'; ctx.fillRect(OUT, charsY, pw, charsH);
    ctx.fillStyle = '#000'; ctx.fillRect(OUT, charsY, pw, BANNER_H);        // 頂端橫幅
    ctx.restore();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, OUT, charsY, pw, charsH, 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(OUT, charsY + BANNER_H); ctx.lineTo(OUT + pw, charsY + BANNER_H); ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = '#e6c67f'; ctx.font = `500 22px ${FONT}`;
    ctx.fillText('用到的角色', OUT + PAD, charsY + BANNER_H / 2 + 1);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.font = `700 20px ${FONT}`;
    ctx.fillText(`${charIds.length} 名`, OUT + pw - PAD, charsY + BANNER_H / 2 + 1);
    if (!charIds.length) {
      ctx.textAlign = 'center'; ctx.fillStyle = '#9ba8c8'; ctx.font = `400 18px ${FONT}`;
      ctx.fillText('尚未使用任何角色', OUT + pw / 2, charsY + BANNER_H + PAD + SH / 2);
    }
    charIds.forEach((id, i) => {
      drawSlot(ctx, OUT + PAD + (i % perRow) * (SW + GAP), charsY + BANNER_H + PAD + Math.floor(i / perRow) * (SH + GAP), id, imgs.get(id) ?? {});
    });
  }

  // ② 配隊
  if (showTeams) {
    teams.forEach((t, i) => {
      const x = OUT + (i % cols) * (CARD_W + COL_GAP);
      const ty = teamsY + Math.floor(i / cols) * (CARD_H + ROW_GAP);
      ctx.fillStyle = 'rgba(14,28,66,.92)'; rr(ctx, x, ty, CARD_W, CARD_H, 14); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#eaedf7'; ctx.font = `500 24px ${FONT}`;
      ctx.fillText(fit(ctx, `${i + 1}. ${t.name}`, CARD_W - PAD * 2), x + PAD, ty + PAD + 26);
      t.slots.forEach((id, k) => drawSlot(ctx, x + PAD + k * (SW + GAP), ty + PAD + NAME_H, id, imgs.get(id) ?? {}));
    });
  }

  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob 失敗'))), 'image/png'));
}

/** 可複製的文字。第一行為【陣容名稱】，其後：
 *  用到的角色（N 名）：角色名稱(E星魂／未持有／試用) …（part 為 chars 或 all）
 *  編號. 隊伍名稱：角色名稱(…) …（每隊一行，編號依顯示順序；part 為 teams 或 all）
 *  持有 → E0～E6；未持有但為試用角色 → 試用；其餘 → 未持有（持有且為試用角色時優先顯示星魂） */
export function buildShareText(set, part = 'all') {
  const token = (id) => {
    const ch = getChar(id);
    const lvl = ownedLevel(id);
    const label = lvl !== null ? `E${lvl}` : set.rules.trial.includes(id) ? '試用' : '未持有';
    return `${ch.name}(${label})`;
  };
  const lines = [`【${set.name}】`];
  if (part !== 'teams') { const ids = usedCharacters(set); lines.push(`用到的角色（${ids.length} 名）：${ids.map(token).join(' ')}`); }
  if (part !== 'chars') lines.push(...set.teams.map((t, i) => `${i + 1}. ${t.name}：${t.slots.filter((v) => v != null).map(token).join(' ')}`));
  return lines.join('\n');
}
