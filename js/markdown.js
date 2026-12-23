// 極簡 Markdown 轉 HTML（僅支援本專案 README 用到的語法：標題、段落、清單、表格、引用、程式碼區塊、粗體、行內程式碼、連結、分隔線）。
// 先跳脫 HTML 再套用語法，因此不會執行內容中的標籤。
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(raw) {
  const codes = [];
  let s = esc(raw).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => (/^(https?:|\.\/|#|\.\.\/)/.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t));
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function mdToHtml(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0, para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i], t = line.trim();
    if (t.startsWith('```')) { // 程式碼區塊（縮排在清單內也視為獨立區塊）
      flush();
      const buf = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) buf.push(lines[i]);
      i++;
      const indent = Math.min(...buf.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length), 99);
      out.push(`<pre><code>${esc(buf.map((l) => l.slice(indent === 99 ? 0 : indent)).join('\n'))}</code></pre>`);
      continue;
    }
    let m;
    if (!t) { flush(); i++; continue; }
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flush(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^-{3,}$/.test(t)) { flush(); out.push('<hr>'); i++; continue; }
    if (t.startsWith('|') && /^\|?\s*:?-{2,}/.test((lines[i + 1] ?? '').trim())) { // 表格
      flush();
      const head = cells(t);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(cells(lines[i]));
      out.push(`<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (t.startsWith('>')) { // 引用
      flush();
      const buf = [];
      for (; i < lines.length && lines[i].trim().startsWith('>'); i++) buf.push(lines[i].trim().replace(/^>\s?/, ''));
      out.push(`<blockquote>${inline(buf.join(' '))}</blockquote>`);
      continue;
    }
    if ((m = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/))) { // 清單（依縮排巢狀）
      flush();
      const stack = []; // { indent, tag }
      for (; i < lines.length; i++) {
        const lm = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (!lm) {
          if (lines[i].trim() && /^\s+\S/.test(lines[i]) && !lines[i].trim().startsWith('```') && stack.length) { out.push(`<br>${inline(lines[i].trim())}`); continue; } // 項目的接續行
          break;
        }
        const indent = lm[1].length, tag = /\d/.test(lm[2]) ? 'ol' : 'ul';
        while (stack.length && indent < stack[stack.length - 1].indent) out.push(`</li></${stack.pop().tag}>`);
        const top = stack[stack.length - 1];
        if (top && indent === top.indent) out.push('</li>');
        else if (!top || indent > top.indent) { out.push(tag === 'ol' ? `<ol start="${parseInt(lm[2], 10)}">` : '<ul>'); stack.push({ indent, tag }); }
        out.push(`<li>${inline(lm[3])}`);
      }
      while (stack.length) out.push(`</li></${stack.pop().tag}>`);
      continue;
    }
    para.push(t);
    i++;
  }
  flush();
  return out.join('\n');
}
