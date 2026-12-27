'use strict';
/* Tiny SVG charts. Colors come from CSS classes so they follow the light and dark themes. */
/* Bar chart you can explore: hover, tap, click or use the arrow keys on a bar to read its exact value below the chart.
   opts.names = full label per bar; opts.info = i => extra lines for the readout. */
function barChart(vals, labels, { fmt = v => v, hi = -1, h = 110, every = 1, names, info } = {}) {
  const W = 320, pl = 4, pr = 4, top = 20, bot = 20, n = vals.length, gap = n > 14 ? 3 : 5;
  const bw = (W - pl - pr - gap * (n - 1)) / n, max = Math.max(1, ...vals), start = hi >= 0 ? hi : n - 1;
  const det = vals.map((v, i) => ({ t: (names && names[i]) || labels[i], v: String(fmt(v)), s: info ? info(i) : [] }));
  let s = `<div class="chartwrap" data-d="${esc(JSON.stringify(det))}"><svg class="chart" viewBox="0 0 ${W} ${h + top + bot}" role="group" aria-label="Bar chart. Select a bar to read its value.">`;
  for (const f of [0, .5, 1]) s += `<line class="grid" x1="0" x2="${W}" y1="${top + h - f * h}" y2="${top + h - f * h}"/>`;
  vals.forEach((v, i) => {
    const bh = Math.max(v ? 2 : 0, Math.round(v / max * h)), x = pl + i * (bw + gap), y = top + h - bh;
    s += `<rect class="bar${i === start ? ' hi' : ''}" x="${x.toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${bh}" rx="3"/>`;
    s += `<text class="val" x="${(i === n - 1 ? x + bw : i === 0 ? x : x + bw / 2).toFixed(1)}" y="${y - 5}" text-anchor="${i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'}">${esc(fmt(v))}</text>`;
    if (i % every === 0 || i === n - 1) s += `<text class="lab" x="${(x + bw / 2).toFixed(1)}" y="${top + h + 14}" text-anchor="middle">${esc(labels[i])}</text>`;
    s += `<rect class="hit" data-act="chart-pick" data-i="${i}" x="${(x - gap / 2).toFixed(1)}" y="0" width="${(bw + gap).toFixed(1)}" height="${h + top + bot}" tabindex="0" role="button" aria-label="${esc(det[i].t + ': ' + det[i].v)}"/>`;
  });
  return s + `</svg><div class="chart-read" aria-live="polite">${readout(det[start])}</div></div>`;
}
function readout(d) {
  if (!d) return '';
  return `<div class="cr-top"><span class="cr-t">${esc(d.t)}</span><b class="num">${esc(d.v)}</b></div>${(d.s || []).map(x => `<div class="cr-s">${esc(x)}</div>`).join('')}`;
}
function chartPick(hit) {
  const w = hit.closest('.chartwrap'); if (!w) return;
  const i = +hit.dataset.i; let d; try { d = JSON.parse(w.dataset.d)[i]; } catch (e) { return; }
  if (!d || w.dataset.i === String(i)) return;
  w.dataset.i = i;
  w.querySelectorAll('.bar').forEach((b, k) => b.classList.toggle('hi', k === i));
  w.querySelector('.chart-read').innerHTML = readout(d);
}
ACT['chart-pick'] = el => chartPick(el);
document.addEventListener('mouseover', e => { const h = e.target.closest && e.target.closest('.chart .hit'); if (h) chartPick(h); });
document.addEventListener('focusin', e => { const h = e.target.closest && e.target.closest('.chart .hit'); if (h) chartPick(h); });
document.addEventListener('keydown', e => {
  const h = e.target.closest && e.target.closest('.chart .hit'); if (!h) return;
  const k = e.key; if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
  const all = [...h.closest('svg').querySelectorAll('.hit')], i = all.indexOf(h);
  const to = all[k === 'Home' ? 0 : k === 'End' ? all.length - 1 : i + (k === 'ArrowRight' ? 1 : -1)];
  if (to) { e.preventDefault(); to.focus(); }
});
function donut(items) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1, r = 38, C = 2 * Math.PI * r;
  let off = 0, s = `<svg class="donut" viewBox="0 0 100 100" role="img" aria-label="Plan mix"><circle class="ring" cx="50" cy="50" r="${r}"/>`;
  items.forEach((it, i) => {
    const len = it.value / total * C;
    s += `<circle class="seg c${i + 1}" cx="50" cy="50" r="${r}" stroke-dasharray="${Math.max(0, len - 1.5).toFixed(2)} ${(C - len + 1.5).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 50 50)"/>`;
    off += len;
  });
  return s + `<text class="dn" x="50" y="53" text-anchor="middle">${total}</text><text class="dl" x="50" y="64" text-anchor="middle">members</text></svg>`;
}
function hbars(items, fmt = v => v) {
  const max = Math.max(1, ...items.map(i => i.value));
  return items.map(i => `<div class="hb"><span>${esc(i.label)}</span><div class="hb-track"><i style="width:${Math.max(i.value ? 3 : 0, Math.round(i.value / max * 100))}%"></i></div><b>${esc(fmt(i.value))}</b></div>`).join('');
}
