'use strict';
// Small, safe Markdown subset: headings, bold/italic, inline code, code blocks (with copy),
// checklists (tappable), bullet and numbered lists, links (http/https only) and #tags.
// Everything is HTML-escaped first, so note text can never inject markup.

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TAG_RE = /(^|[\s(])#([A-Za-z0-9_\-äöüÄÖÜß]{1,40})/g;

function mdInline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  s = s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(TAG_RE, '$1<span class="tag" data-tag="$2">#$2</span>');
  s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + esc(codes[+i]) + '</code>');
  return s;
}

function md(src) {
  const L = String(src || '').replace(/\r/g, '').split('\n');
  const out = []; let list = null, para = [], codeIdx = 0;
  const flushPara = () => { if (para.length) { out.push('<p>' + para.map(mdInline).join('<br>') + '</p>'); para = []; } };
  const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  const openList = t => { if (list !== t) { closeList(); out.push('<' + t + (t === 'ul' ? '' : '') + '>'); list = t; } };
  for (let i = 0; i < L.length; i++) {
    const line = L[i];
    let m;
    if ((m = line.match(/^\s*```\s*([\w+-]*)\s*$/))) {
      flushPara(); closeList();
      const buf = []; i++;
      while (i < L.length && !/^\s*```\s*$/.test(L[i])) buf.push(L[i++]);
      out.push('<div class="code"><div class="codebar"><span>' + esc(m[1] || 'code') + '</span><button type="button" class="copy" data-copy="' + (codeIdx++) + '">Copy</button></div><pre><code>' + esc(buf.join('\n')) + '</code></pre></div>');
      continue;
    }
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flushPara(); closeList(); const h = m[1].length + 1; out.push('<h' + h + '>' + mdInline(m[2]) + '</h' + h + '>'); continue; }
    if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/))) {
      flushPara(); openList('ul class="checks"');
      const done = m[1] !== ' ';
      out.push('<li class="chk' + (done ? ' done' : '') + '"><button type="button" class="box" data-line="' + i + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Mark as open' : 'Mark as done') + '"></button><span>' + mdInline(m[2]) + '</span></li>');
      continue;
    }
    if ((m = line.match(/^\s*[-*]\s+(.*)$/))) { flushPara(); openList('ul'); out.push('<li>' + mdInline(m[1]) + '</li>'); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); openList('ol'); out.push('<li>' + mdInline(m[1]) + '</li>'); continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flushPara(); closeList(); out.push('<hr>'); continue; }
    closeList(); para.push(line);
  }
  flushPara(); closeList();
  return out.join('').replace(/<\/ul class="checks">/g, '</ul>');
}

// code block sources in order, for the Copy buttons
function mdCodeBlocks(src) {
  const L = String(src || '').replace(/\r/g, '').split('\n'), blocks = [];
  for (let i = 0; i < L.length; i++) {
    if (/^\s*```\s*[\w+-]*\s*$/.test(L[i])) { const b = []; i++; while (i < L.length && !/^\s*```\s*$/.test(L[i])) b.push(L[i++]); blocks.push(b.join('\n')); }
  }
  return blocks;
}

// tags outside code
function mdTags(src) {
  const s = String(src || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  const t = new Set(); let m; TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(s))) t.add(m[2].toLowerCase());
  return [...t];
}

// checklist progress [done, total]
function mdChecks(src) {
  let d = 0, n = 0; let inCode = false;
  for (const l of String(src || '').split('\n')) {
    if (/^\s*```/.test(l)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const m = l.match(/^\s*[-*]\s+\[( |x|X)\]/); if (m) { n++; if (m[1] !== ' ') d++; }
  }
  return [d, n];
}
function mdOpenItems(src) {
  const o = []; let inCode = false; const L = String(src || '').split('\n');
  L.forEach((l, i) => { if (/^\s*```/.test(l)) { inCode = !inCode; return; } if (inCode) return; const m = l.match(/^\s*[-*]\s+\[ \]\s?(.*)$/); if (m) o.push({ line: i, text: m[1] }); });
  return o;
}
function mdToggle(src, line) {
  const L = String(src || '').split('\n');
  if (L[line] != null) L[line] = L[line].replace(/\[( |x|X)\]/, (m, c) => c === ' ' ? '[x]' : '[ ]');
  return L.join('\n');
}
function mdPlain(src) { return String(src || '').replace(/```[\s\S]*?```/g, ' [code] ').replace(/[#*`>\[\]_-]+/g, ' ').replace(/\s+/g, ' ').trim(); }
