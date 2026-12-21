// 將隊伍組合繪製成 PNG 圖片（Canvas 2D）。圖檔與網站同源（icons/），畫布不會被汙染，可安全輸出。
import { D, getChar, iconUrl } from './data.js';
import { ownedLevel } from './state.js';

const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif';
const SLOT = 112, GAP = 12, PAD = 20, NAME_H = 40;
const CARD_W = PAD * 2 + SLOT * 4 + GAP * 3;      // 524
const CARD_H = PAD + NAME_H + SLOT + PAD;          // 192
const OUT = 40, COL_GAP = 24, ROW_GAP = 20, HEAD_H = 120;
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
    rr(ctx, x, y, SLOT, SLOT, 10); ctx.fill();
    ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(230,198,127,.35)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  const ch = getChar(id);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (ch.na) {
    ctx.fillStyle = '#1b2142'; rr(ctx, x, y, SLOT, SLOT, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#9ba8c8'; ctx.font = `700 20px ${FONT}`; ctx.fillText('N/A', x + SLOT / 2, y + SLOT / 2);
    return;
  }
  ctx.save();
  rr(ctx, x, y, SLOT, SLOT, 10); ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + SLOT, y + SLOT);
  if (ch.rarity === 4) { g.addColorStop(0, '#a67ee0'); g.addColorStop(1, '#5a3a9a'); } // 4 星紫色
  else { g.addColorStop(0, '#c3a064'); g.addColorStop(1, '#6d5030'); }                 // 5 星金色
  ctx.fillStyle = g; ctx.fillRect(x, y, SLOT, SLOT);
  if (im.char) drawCover(ctx, im.char, x, y, SLOT, SLOT);
  else { ctx.fillStyle = '#fff'; ctx.font = `600 18px ${FONT}`; ctx.fillText(fit(ctx, ch.name, SLOT - 12), x + SLOT / 2, y + SLOT / 2); }
  const lvl = ownedLevel(id); // null＝未持有
  if (lvl === null) { ctx.fillStyle = 'rgba(5,8,20,.62)'; ctx.fillRect(x, y, SLOT, SLOT); } // 未持有：暗化
  ctx.restore();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, x, y, SLOT, SLOT, 10); ctx.stroke();

  // 左上：屬性（無圖則色塊加單字）
  const el = D.elByName.get(ch.element);
  if (im.element) ctx.drawImage(im.element, x + 4, y + 4, 32, 32);
  else if (ch.element) {
    ctx.fillStyle = el?.color || '#667'; ctx.beginPath(); ctx.arc(x + 20, y + 20, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `700 15px ${FONT}`; ctx.fillText(ch.element.slice(0, 1), x + 20, y + 21);
  }
  // 右下：持有狀況（星魂數字；未持有顯示「無」）
  const txt = lvl === null ? '無' : String(lvl);
  ctx.font = `700 18px ${FONT}`;
  const bw = Math.max(26, ctx.measureText(txt).width + 14), bh = 24;
  ctx.fillStyle = 'rgba(0,0,0,.78)'; rr(ctx, x + SLOT - bw - 5, y + SLOT - bh - 5, bw, bh, 6); ctx.fill();
  ctx.fillStyle = lvl === null ? '#9ba8c8' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(txt, x + SLOT - 5 - bw / 2, y + SLOT - 5 - bh / 2 + 1);
  // 左下：命途（無圖則留白）
  if (im.path) {
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.arc(x + 20, y + SLOT - 20, 16, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(im.path, x + 8, y + SLOT - 32, 24, 24);
  }
}

/** 回傳 PNG Blob。set：{ name, allowDuplicate, teams: [{ name, slots }] } */
export async function buildShareImage(set) {
  const teams = set.teams;
  const cols = teams.length > 1 ? 2 : 1;
  const rows = Math.ceil(teams.length / cols);
  const W = OUT * 2 + cols * CARD_W + (cols - 1) * COL_GAP;
  const H = HEAD_H + rows * CARD_H + (rows - 1) * ROW_GAP + OUT;
  const scale = Math.min(2, Math.sqrt(14e6 / (W * H))); // 控制總像素，避免超過瀏覽器畫布上限

  // 預先載入所有圖片
  const ids = [...new Set(teams.flatMap((t) => t.slots).filter((v) => v != null))];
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

  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = '#eaedf7'; ctx.font = `700 40px ${FONT}`;
  ctx.fillText(fit(ctx, set.name, W - OUT * 2), OUT, 68);
  ctx.fillStyle = '#e6c67f'; ctx.font = `400 20px ${FONT}`;
  ctx.fillText(`${set.allowDuplicate ? '可重複角色' : '不重複角色'} ・ ${teams.length} 支隊伍`, OUT, 102);
  ctx.textAlign = 'right'; ctx.fillStyle = '#9ba8c8'; ctx.font = `400 16px ${FONT}`;
  ctx.fillText('星鐵編隊器 HSR Team Builder', W - OUT, 102);
  ctx.fillText('右下角數字為星魂，「無」代表未持有', W - OUT, 76);

  teams.forEach((t, i) => {
    const x = OUT + (i % cols) * (CARD_W + COL_GAP);
    const y = HEAD_H + Math.floor(i / cols) * (CARD_H + ROW_GAP);
    ctx.fillStyle = 'rgba(14,28,66,.92)'; rr(ctx, x, y, CARD_W, CARD_H, 14); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#eaedf7'; ctx.font = `500 24px ${FONT}`;
    ctx.fillText(fit(ctx, t.name, CARD_W - PAD * 2), x + PAD, y + PAD + 26);
    t.slots.forEach((id, k) => drawSlot(ctx, x + PAD + k * (SLOT + GAP), y + PAD + NAME_H, id, imgs.get(id) ?? {}));
  });

  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob 失敗'))), 'image/png'));
}
