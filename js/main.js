'use strict';
/* Shell: routing, modals, toasts, event handling, demo guide and start-up. */
const ui = { route: 'start', lastDesk: 'gate', portal: null, gate: { mode: 'in', last: null, sel: null, token: '' }, q: '', filter: 'all', leadFilter: 'all', trialDone: null, session: null, authTab: 'in', adminTab: 'reports', pending: null, repMonth: null, repFilter: 'qr' };
const ROUTES = { start: startView, website: siteView, portal: portalView, gate: gateView, fees: feesView, members: membersView, leads: leadsView, requests: requestsView, owner: ownerView, admin: adminView };
const DESK = ['gate', 'fees', 'members', 'leads', 'requests'];
const APPOF = { start: 'start', website: 'site', portal: 'member', owner: 'owner', gate: 'owner', fees: 'owner', members: 'owner', leads: 'owner', requests: 'owner', admin: 'owner' };
const APPNAME = { start: '', site: 'Website', member: 'Member app', owner: 'Owner app' };

/* ---------- navigation and rendering ---------- */
function go(to) {
  if (!ROUTES[to]) return;
  ui.route = to; if (DESK.includes(to)) ui.lastDesk = to;
  try { if (location.hash !== '#' + to) location.hash = to; } catch (e) { /* hash may be locked */ }
  render(); window.scrollTo(0, 0);
}
function render() {
  const r = ui.route;
  const locked = APPOF[r] === 'owner' && !signedIn();
  $('#view').innerHTML = locked ? authView() : ROUTES[r]();
  if (r === 'owner' && !locked && demoDone('owner')) save();
  setupSiteCta();
  if (r === 'portal' && ui.portal) { if (demoDone('portal')) save(); tickPortal(); }
  chrome();
  if (ui.route !== 'gate' && camStream) camStop();
  attachCam();
}
const unreadCount = () => db.alerts.filter(a => !a.read && !a.done).length;
function chrome() {
  const app = APPOF[ui.route];
  document.body.dataset.app = app;
  const tag = $('#apptag'); tag.textContent = APPNAME[app]; tag.hidden = !APPNAME[app];
  const n = unreadCount(), b = $('#bellbadge'); b.textContent = n; b.hidden = !n;
  const inOwner = app === 'owner' && signedIn();
  $('#bellbtn').hidden = !inOwner; $('#signoutbtn').hidden = !inOwner;
  $('#guidebtn').hidden = app === 'member' || app === 'site';
  $('#switchapp').hidden = app === 'start';
  $('#gymname').textContent = db.gym.name;
  $('#guideprog').textContent = `${Object.keys(db.demo.done).filter(k => GUIDE.some(g => g.key === k)).length}/${GUIDE.length}`;
}
function openModal(html, opt = {}) {
  closeModal();
  const b = document.createElement('div'); b.className = 'mback'; b.id = 'mback'; if (opt.lock) b.dataset.lock = '1';
  b.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  b.addEventListener('click', e => { if (e.target === b && !b.dataset.lock) closeModal(); });
  document.body.appendChild(b);
  const f = $('input:not([type=hidden]),select', b); if (f && matchMedia('(hover:hover)').matches) f.focus();
}
const closeModal = () => { const b = $('#mback'); if (b) b.remove(); };
let toastT;
function toast(msg, bad) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3200);
}
let actx;
function beep(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const seq = { green: [[880, .12]], yellow: [[520, .12], [520, .12]], red: [[190, .45]], info: [[440, .1]] }[kind] || [];
    let t = actx.currentTime;
    for (const [f, d] of seq) { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; o.type = kind === 'red' ? 'sawtooth' : 'sine'; g.gain.value = .04; o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d); t += d + .08; }
  } catch (e) { /* sound is optional */ }
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault(); FORMS[f.dataset.form]?.(f, Object.fromEntries(new FormData(f)));
});
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) CHANGE[el.dataset.change]?.(el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) INPUT[el.dataset.input]?.(el); });
document.addEventListener('keydown', e => { const b = $('#mback'); if (e.key === 'Escape' && b && !b.dataset.lock) closeModal(); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (ROUTES[h] && h !== ui.route) { ui.route = h; if (DESK.includes(h)) ui.lastDesk = h; render(); } });

ACT.go = el => go(el.dataset.to);
ACT.close = closeModal;
ACT.scroll = el => { const t = document.getElementById(el.dataset.to); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
ACT.refresh = () => { render(); toast('Dashboard refreshed'); };

/* gate */
let camStream = null, camTimer = null, camLast = { code: '', t: 0 };
const camSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.jsQR);
function attachCam() { const v = $('#cam'); if (v && camStream && v.srcObject !== camStream) { v.srcObject = camStream; v.play().catch(() => { }); } }
function camStop() { if (camStream) camStream.getTracks().forEach(t => t.stop()); camStream = null; clearInterval(camTimer); ui.gate.cam = false; }
function camLoop() {
  const v = $('#cam'); if (!camStream || !v || v.readyState < 2 || !v.videoWidth) return;
  const w = 360, h = Math.round(w * v.videoHeight / v.videoWidth), c = camLoop.c || (camLoop.c = document.createElement('canvas'));
  c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(v, 0, 0, w, h);
  const code = jsQR(x.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
  if (code && code.data && (code.data !== camLast.code || Date.now() - camLast.t > 4000)) { camLast = { code: code.data, t: Date.now() }; ui.gate.token = code.data; doScan(code.data); }
}
ACT['cam-start'] = async () => {
  try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch (e) { toast('The camera is not available here. Use the scan buttons instead.', true); return; }
  ui.gate.cam = true; render(); clearInterval(camTimer); camTimer = setInterval(camLoop, 300);
};
ACT['cam-stop'] = () => { camStop(); render(); };
function doScan(token) {
  const r = processScan(token, ui.gate.mode);
  ui.gate.last = r; beep(r.color); render();
  if (r.collect && r.member) toast(`Fee alert: ${r.member.name} · ${inr(pendingAmount(r.member))} pending`, r.color === 'red');
  else if (r.flag === 'share') toast('Card sharing alert sent to the owner', true);
  else if (r.note && r.member) toast(`${first(r.member.name)} was notified in the Member app`);
  return r;
}
const selMember = () => memberOf(ui.gate.sel) || db.members[0];
ACT['gate-mode'] = el => { ui.gate.mode = el.dataset.mode; render(); };
ACT['gate-clear'] = () => { ui.gate.last = null; render(); };
ACT['scan-live'] = () => { const t = tokenFor(selMember()); ui.gate.token = t; doScan(t); };
ACT['scan-old'] = () => doScan(tokenFor(selMember(), Date.now() - 3 * SLOT));
ACT['scan-again'] = () => ui.gate.token ? doScan(ui.gate.token) : toast('Scan a live QR first, then scan it again.', true);
ACT.scenario = el => { ui.gate.sel = el.dataset.id; ACT['scan-live'](); };
ACT['scenario-share'] = el => {
  ui.gate.sel = el.dataset.id; ui.gate.mode = 'in';
  const t = tokenFor(selMember()); ui.gate.token = t; processScan(t, 'in'); doScan(t);
  toast('The member entered once. A second person then used the same QR.', true);
};
CHANGE.demosel = el => { ui.gate.sel = el.value; };
FORMS.scan = (f, d) => { const t = (d.tok || '').trim(); if (!t) return toast('Paste or scan a QR code first.', true); ui.gate.token = t; doScan(t); };

/* fees, members */
ACT['fee-modal'] = el => openModal(feeModal(el.dataset.id));
CHANGE.feeplan = el => {
  const m = memberOf(el.dataset.id), p = planOf(el.value);
  $('#feeamt').value = p.price; $('#feeprev').innerHTML = `New expiry date: <b>${feePreview(m, p.id)}</b>`;
};
FORMS.fee = (f, d) => {
  const m = memberOf(f.dataset.id), amt = +d.amount;
  if (!(amt > 0)) return toast('Enter the amount received.', true);
  const ref = (d.ref || '').trim(), re = refError(ref); if (re) return toast(re, true);
  if (ref && db.payments.some(x => x.ref === ref)) return toast('This reference was already used for another payment.', true);
  const p = collectFee({ memberId: m.id, planId: d.planId, amount: amt, mode: d.mode, ref, src: d.src === 'qr' ? 'qr' : undefined });
  const l = ui.gate.last;
  if (l && l.member && l.member.id === m.id) ui.gate.last = { color: 'green', title: 'Fee received', msg: l.color === 'red' ? `${m.name} is renewed till ${fmtDY(m.exp)}. Ask them to scan the live QR again to enter.` : `${m.name} is renewed till ${fmtDY(m.exp)}. Entry was already recorded.`, member: m };
  openModal(receiptModal(p)); render(); beep('green');
};
ACT['fee-qr'] = el => {
  const f = el.closest('form'), amt = +f.elements.amount.value;
  if (!(amt > 0)) return toast('Enter the amount first.', true);
  openModal(qrPayModal(el.dataset.id, f.elements.planId.value, amt));
};
ACT['qr-paid'] = el => {
  const utr = ($('#qrutr').value || '').trim();
  if (utr && utrError(utr)) return void ($('#qrerr').textContent = utrError(utr));
  FORMS.fee({ dataset: { id: el.dataset.id } }, { amount: el.dataset.amt, planId: el.dataset.plan, mode: payCfg() ? payCfg().provider : 'UPI', ref: utr, src: 'qr' });
};
ACT['claim-yes'] = el => { const p = decideClaim(el.dataset.id, true); if (p) { openModal(receiptModal(p)); render(); beep('green'); } };
ACT['claim-no'] = el => askModal('Payment not received?', 'The member will be told the front desk could not find this payment.', 'claim-no-yes', el.dataset.id, 'Not received');
ACT['claim-no-yes'] = el => { decideClaim(el.dataset.id, false); closeModal(); render(); toast('Member told the payment was not found'); };
FORMS.claim = (f, d) => {
  const m = memberOf(f.dataset.id), utr = (d.utr || '').replace(/\s/g, ''), err = utrError(utr);
  if (err) return void ($('#claimerr').textContent = err);
  addClaim({ memberId: m.id, utr }); render(); toast('Sent to the front desk. You will be told when it is confirmed.');
};
ACT['member-open'] = el => openModal(memberModal(el.dataset.id));
ACT['add-member'] = () => openModal(addMemberModal());
FORMS.member = (f, d) => {
  const err = t => { $('#merr').textContent = t; };
  const name = (d.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2) return err('Enter the member name.');
  if (!/^\d{10}$/.test(d.phone || '')) return err('Enter a 10 digit mobile number.');
  if (db.members.some(m => m.phone === d.phone)) return err('A member with this number already exists.');
  const ref = (d.ref || '').trim(), re = refError(ref); if (re) return err(re);
  const { p } = addMember({ name, phone: d.phone, gender: d.gender, planId: d.planId, mode: d.mode, ref });
  if (f.dataset.lead) { const l = db.leads.find(x => x.id === f.dataset.lead); if (l) { l.status = 'converted'; commit(); } }
  openModal(receiptModal(p)); render(); toast(`${name} is now a member`);
};
ACT['renew-qr'] = el => { const m = memberOf(el.dataset.id); m.qrVer++; m.passVer = (m.passVer || 0) + 1; commit(); openModal(memberModal(m.id)); toast('QR and printed pass reset. Old copies stop working.'); };
ACT.copypass = el => (navigator.clipboard ? navigator.clipboard.writeText(passToken(memberOf(el.dataset.id))) : Promise.reject()).then(() => toast('Pass code copied'), () => toast('Copy is blocked here.', true));
ACT.block = el => { const m = memberOf(el.dataset.id); m.blocked = !m.blocked; audit(m.blocked ? 'Entry blocked' : 'Entry unblocked', m.name); commit(); openModal(memberModal(m.id)); render(); toast(m.blocked ? 'Entry blocked' : 'Entry allowed again'); };
ACT['mem-filter'] = el => { ui.filter = el.dataset.f; render(); };
INPUT.memq = el => { ui.q = el.value; $('#memlist').innerHTML = memberRows(); };

/* leads, requests, alerts */
ACT['lead-filter'] = el => { ui.leadFilter = el.dataset.f; render(); };
ACT['lead-convert'] = el => openModal(addMemberModal(db.leads.find(l => l.id === el.dataset.id)));
CHANGE.leadstatus = el => { db.leads.find(l => l.id === el.dataset.id).status = el.value; commit(); render(); };
ACT['fz-yes'] = el => { const r = db.freezeReqs.find(x => x.id === el.dataset.id), m = r && memberOf(r.memberId); if (m && !planFreezes(planOf(m.planId))) return toast(freezeWhy(m), true); decideFreeze(el.dataset.id, true); render(); toast('Freeze approved. Expiry date moved forward.'); };
ACT['fz-no'] = el => { decideFreeze(el.dataset.id, false); render(); toast('Freeze request rejected'); };
ACT.bell = () => openModal(alertsModal());
ACT['alerts-read'] = () => { db.alerts.forEach(a => { a.read = true; }); save(); closeModal(); chrome(); };
ACT['alert-go'] = el => {
  const t = el.dataset.type, id = el.dataset.id;
  if (t === 'digest' || t === 'claim') { closeModal(); go('fees'); } else if (t === 'fee') openModal(feeModal(id)); else if (t === 'share' || t === 'pin') openModal(memberModal(id));
  else { closeModal(); go(t === 'freeze' ? 'requests' : 'leads'); }
};
/* WhatsApp: the app opens the chat with the message ready. Sending is one tap by the person on their own phone. */
const openWa = url => { try { window.open(url, '_blank', 'noopener'); } catch (e) { location.href = url; } };
ACT['wa-note'] = el => { const n = noteList().find(x => x.id === el.dataset.id), m = n && memberOf(n.memberId); if (n && m) openWa(waLink(m.phone, n.wa || `${n.title}. ${n.body}`)); };
ACT['notes-read'] = el => { notesFor(el.dataset.id).forEach(n => { n.read = true; }); save(); const c = $('#notescard'); if (c) c.innerHTML = notesInner(memberOf(el.dataset.id)); };
ACT['remind-send'] = el => {
  const m = memberOf(el.dataset.id), r = m && reminderFor(m); if (!r) return toast('This member no longer needs a reminder.');
  openWa(waLink(m.phone, reminderText(m, r, false))); markReminded(m, r); render();
};
function queueModal() {
  const todo = reminderList().filter(x => !sentAt(x.r)), all = reminderList().length;
  if (!todo.length) return `<div class="mh"><h2>All reminders opened</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:14px">${all ? 'Every member on today\'s list has been opened on WhatsApp.' : 'Nobody needs a reminder today.'}</p><button class="btn primary block" data-act="close">Done</button>`;
  const { m, r } = todo[0], done = all - todo.length;
  return `<div class="mh"><div><h2>Send reminders</h2><div class="mute sm">${done + 1} of ${all}</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="bar-track" style="margin-bottom:14px"><i style="width:${Math.round(done / all * 100)}%"></i></div>
  <div class="item" style="margin-bottom:10px">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(reminderTitle(r))} · ${inr(pendingAmount(m))}</div></div></div>
  <p class="note" style="margin-bottom:14px">${esc(reminderText(m, r, false))}</p>
  <div class="row"><button class="btn primary grow" data-act="remind-next" data-id="${m.id}">Open WhatsApp</button><button class="btn" data-act="remind-skip" data-id="${m.id}">Skip</button></div>
  <p class="xs mute" style="margin-top:10px">WhatsApp opens with the message ready. Tap Send there, then come back for the next member.</p>`;
}
ACT['remind-queue'] = () => openModal(queueModal());
ACT['remind-next'] = el => { const m = memberOf(el.dataset.id), r = m && reminderFor(m); if (m && r) { openWa(waLink(m.phone, reminderText(m, r, false))); markReminded(m, r); } openModal(queueModal()); render(); };
ACT['remind-skip'] = el => { const m = memberOf(el.dataset.id), r = m && reminderFor(m); if (r) { db.reminded = db.reminded || {}; db.reminded[r.key] = -1; save(); } openModal(queueModal()); };
ACT['owner-digest'] = () => {
  const p = String(db.gym.ownerPhone || '').replace(/\D/g, '');
  if (!/^[6-9]\d{9}$/.test(p)) { toast('Add your own WhatsApp number in Admin > Settings first.', true); ui.adminTab = 'settings'; go('admin'); return; }
  openWa(waLink(p, ownerDigestText()));
};
ACT['owner-out'] = el => { logEv({ memberId: el.dataset.id, kind: 'out', result: 'green' }); commit(); render(); toast('Checked out'); };

/* member app */
ACT['portal-pick'] = el => { ui.portal = el.dataset.id; render(); };
ACT['portal-out'] = () => { ui.portal = null; ui.setPin = null; ui.forgot = false; ui.forgotDone = null; render(); };
ACT['banner-x'] = () => { const b = $('#scanbanner'); if (b) b.remove(); };
ACT.copytok = () => {
  const t = $('#qrbox')?.dataset.tok || '';
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Code copied. Paste it into the gate scanner.'), () => toast('Copy is blocked here. Select the code text below the QR.', true));
};
ACT['portal-scan'] = () => {
  if (!signedIn()) { toast('The gate scanner is in the Owner app. Sign in as the owner first.', true); go('owner'); return; }
  const m = memberOf(ui.portal); ui.gate.sel = m.id; ui.gate.mode = 'in';
  const t = tokenFor(m); ui.gate.token = t; ui.route = 'gate'; ui.lastDesk = 'gate';
  try { location.hash = 'gate'; } catch (e) { }
  doScan(t); window.scrollTo(0, 0);
};
FORMS.freeze = (f, d) => {
  const m = memberOf(f.dataset.id), err = freezeError(m, d.from, +d.days);
  if (err) return void ($('#fzerr').textContent = err);
  requestFreeze({ memberId: m.id, from: d.from, days: +d.days, reason: (d.reason || '').trim().slice(0, 120) });
  render(); toast('Freeze request sent to the front desk');
};

/* website */
FORMS.trial = (f, d) => {
  const name = (d.name || '').trim();
  if (name.length < 2) return void ($('#terr').textContent = 'Please enter your name.');
  if (!/^\d{10}$/.test(d.phone || '')) return void ($('#terr').textContent = 'Enter a 10 digit mobile number.');
  const email = (d.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return void ($('#terr').textContent = 'That email address does not look right.');
  if (!interestOptions().includes(d.goal)) return void ($('#terr').textContent = 'Choose what you are interested in.');
  ui.trialDone = addLead({ name, phone: d.phone, email, goal: d.goal, slot: d.slot });
  render(); const t = $('#trial'); if (t) t.scrollIntoView({ behavior: 'smooth' });
};
ACT['trial-again'] = () => { ui.trialDone = null; render(); };

/* ---------- demo guide ---------- */
const GUIDE = [
  { key: 'gate', title: 'QR entry', how: 'Open the Owner app, Gate tab, and tap the one tap scenarios. Green means welcome, yellow means fee due, red means entry band.', btn: 'Open gate', to: 'gate' },
  { key: 'share', title: 'Card sharing alert', how: 'One card, one person. The QR changes every 30 seconds and after every entry, so a shared screenshot is caught and the owner is alerted.', btn: 'Run the sharing scenario', run: 'share' },
  { key: 'fees', title: 'Fees and dues', how: 'See who has expired, collect a fee, and watch the expiry date move and the alert clear.', btn: 'Open fees', to: 'fees' },
  { key: 'owner', title: 'Owner dashboard', how: "Today's collection, pending dues, live members and busy hours on one screen.", btn: 'Open Owner app', to: 'owner' },
  { key: 'portal', title: 'Member app', how: 'Log in as a member to see the live QR, attendance, fee date and history. Send a freeze request, then approve it in the Owner app under Freeze requests.', btn: 'Open member app', to: 'portal' },
  { key: 'site', title: 'Gym website', how: 'Fill in the free trial form. The lead shows up in the Owner app under Leads.', btn: 'Open website', to: 'website' }
];
function guideModal() {
  const done = GUIDE.filter(g => db.demo.done[g.key]).length;
  return `<div class="mh"><div><h2>Demo guide</h2><div class="mute sm">Six features. The Owner app needs your owner sign in, which you create once.</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="progress" aria-label="${done} of 6 tried"><i style="width:${Math.round(done / 6 * 100)}%"></i></div><div class="xs mute">${done} of 6 tried</div>
  <div style="margin-top:6px">${GUIDE.map((g, i) => `<div class="gstep ${db.demo.done[g.key] ? 'done' : ''}"><span class="gnum">${db.demo.done[g.key] ? '✓' : i + 1}</span><div class="grow"><b>${g.title}</b><p class="sm mute" style="margin:3px 0 8px">${g.how}</p><button class="btn sm" data-act="guide-go" data-i="${i}">${g.btn}</button></div></div>`).join('')}</div>
  <div class="note" style="margin-top:12px"><b>What this demo is.</b> All data is made up and stays in this browser. A live gym also needs a server so reception, owner and member phones share one database, a camera scanner at the gate, and real WhatsApp or SMS sending.</div>`;
}
ACT.guide = () => openModal(guideModal());
ACT['guide-go'] = el => {
  const g = GUIDE[+el.dataset.i]; closeModal();
  if (g.run === 'share') { const m = db.members.find(x => x.name === 'Pooja Rawat'); if (m) { go('gate'); ACT['scenario-share']({ dataset: { id: m.id } }); } }
  else go(g.to);
};
ACT.reset = () => openModal(`<div class="mh"><h2>Reset demo data?</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:16px">This brings back the original sample members, payments and leads. Changes you made are removed.</p><div class="row"><button class="btn primary grow" data-act="reset-yes">Reset</button><button class="btn grow" data-act="close">Cancel</button></div>`);
ACT['reset-yes'] = () => { resetDemo(); Object.assign(ui, { portal: null, q: '', filter: 'all', leadFilter: 'all', trialDone: null }); ui.gate = { mode: 'in', last: null, sel: (db.members[0] || {}).id || '', token: '' }; closeModal(); go('start'); toast('Demo data reset'); };

/* ---------- start ---------- */
async function start(saved) {
  if (CLOUD) { installCloud(); await cloudBoot(); }
  else { db = loadDb(saved); ensureNotes(); ensurePins(); syncFeeAlerts(); syncReminders(); save(); restoreSession(); }
  ui.gate.sel = (db.members[0] || {}).id || '';
  if (CLOUD && cloud.gym) { ensureNotes(); ensurePins(); }
  try { window.claude?.hot?.snapshot(() => ({ db })); } catch (e) { }
  const h = location.hash.slice(1); ui.route = ROUTES[h] ? h : (CLOUD && cloud.mem ? 'portal' : (ui.route === 'owner' ? 'owner' : 'start')); if (DESK.includes(ui.route)) ui.lastDesk = ui.route;
  render();
  setInterval(tickPortal, 1000);
  setInterval(() => { if (ui.session && !signedIn()) { render(); toast('Your session ended. Sign in again.'); } }, 20000);
  setInterval(() => { if (CLOUD && !cloud.gym) return; const a = syncFeeAlerts(), b = syncReminders(); if (a || b) { save(); chrome(); if (a && signedIn()) toast('New fee alert. Open the bell to see it.'); } }, 60000);
  /* member phone and gate phone in two tabs or windows of the same browser stay in step (offline demo only) */
  if (!CLOUD) window.addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      const d = JSON.parse(e.newValue); if (!d || d.v !== 1) return; db = d;
      const t = document.activeElement && document.activeElement.tagName;
      if (ui.route === 'portal') tickPortal(); else if (!$('#mback') && !/INPUT|SELECT|TEXTAREA/.test(t || '') && !camStream) render();
      chrome();
    } catch (err) { }
  });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
