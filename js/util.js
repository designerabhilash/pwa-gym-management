'use strict';
/* Small helpers shared by every view. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 864e5;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => ymd(new Date());
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / DAY);
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const fmtD = s => parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtDY = s => parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtT = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const atDay = (s, h, mi) => { const d = parse(s); d.setHours(h, mi, 0, 0); return d.getTime(); };
const ago = t => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (m < 1440) return Math.round(m / 60) + ' h ago';
  return Math.round(m / 1440) + ' d ago';
};
const dur = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm'; };
const first = n => String(n).split(' ')[0];
const initials = n => String(n).split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
const hueOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = (n, cls = '') => `<span class="avatar ${cls}" style="--h:${hueOf(n)}" aria-hidden="true">${esc(initials(n))}</span>`;
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gymDaysSoFar = () => { // Mon to Sat days from the 1st to today
  const n = new Date(); let c = 0;
  for (let d = 1; d <= n.getDate(); d++) if (new Date(n.getFullYear(), n.getMonth(), d).getDay() !== 0) c++;
  return c;
};
const waLink = (phone, text) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

/* online mode (Supabase) is on when config.js gives a project URL and key */
const CLOUD = (window.VX9_CLOUD && window.VX9_CLOUD.url && window.VX9_CLOUD.key) ? window.VX9_CLOUD : null;
const cloud = { gym: null, status: 'idle', dirty: false, busy: false, base: null, sentAuth: {}, sentViews: {}, mem: null, loading: false, offline: false, guest: null };

/* handler registries, shared by main.js and auth.js */
const ACT = {}, FORMS = {}, CHANGE = {}, INPUT = {};

/* payment modes: Google Pay and Paytm mean the gym's own QR code at the counter */
const PAY_MODES = [['Google Pay', 'Google Pay QR'], ['Paytm', 'Paytm QR'], ['Cash', 'Cash'], ['Card', 'Card'], ['UPI', 'Other UPI']];
const payLabel = k => (PAY_MODES.find(x => x[0] === k) || [k, k])[1];
const isQrPay = k => k === 'Google Pay' || k === 'Paytm';
const payOptions = sel => PAY_MODES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
const refError = v => v && !/^[A-Za-z0-9]{6,30}$/.test(v) ? 'The reference must be 6 to 30 letters or digits.' : '';
