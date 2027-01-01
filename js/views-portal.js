'use strict';
/* Member app: live QR, attendance, fee date, payment history and freeze requests. */
const IC = {
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 3h6"/></svg>',
  card: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18"/></svg>',
  snow: '<svg viewBox="0 0 24 24"><path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/></svg>'
};
function qrSvg(t) {
  try {
    if (!window.qrcode) throw new Error('no lib');
    const q = qrcode(0, 'M'); q.addData(t); q.make();
    return q.createSvgTag({ cellSize: 1, margin: 0, scalable: true });
  } catch (e) { return `<div style="font:11px monospace;word-break:break-all;color:#222;padding:8px">${esc(t)}</div>`; }
}
const NOTE_DOT = { in: 'green', out: '', pay: 'green', wait: 'yellow', remind: 'yellow', denied: 'red', alert: 'red' };
const NOTE_ICON = { in: 'Checked in', out: 'Checked out', pay: 'Payment', remind: 'Fee reminder', denied: 'Entry', alert: 'Security' };
function notesInner(m) {
  const ns = notesFor(m.id).slice(0, 8), un = unreadNotes(m.id);
  const rows = ns.map(n => `<div class="item note-row ${n.read ? '' : 'unread'}" style="align-items:flex-start"><span class="log-dot ${NOTE_DOT[n.kind] || ''}" style="margin-top:6px"></span><div class="grow"><div class="t" style="white-space:normal">${esc(n.title)}</div><div class="s" style="white-space:normal">${esc(n.body)}</div></div><span class="xs mute" style="white-space:nowrap">${ago(n.t)}</span></div>`).join('') || '<div class="empty">Nothing yet. Check-ins, check-outs, payments and fee reminders show up here.</div>';
  return `<div class="tile-row" style="margin-bottom:8px"><span class="tile-ic">${IC.bell}</span><div class="grow"><h3>Notifications</h3><div class="sm mute">Every time your card is scanned or a payment is recorded</div></div>${un ? `<span class="pill warn">${un} new</span>` : ''}</div><div class="list">${rows}</div>${un ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-act="notes-read" data-id="${m.id}">Mark all as read</button></div>` : ''}`;
}
function showScanBanner(n) {
  const old = $('#scanbanner'); if (old) old.remove();
  const b = document.createElement('div'); b.id = 'scanbanner'; b.className = 'scanbanner ' + (NOTE_DOT[n.kind] || 'info'); b.setAttribute('role', 'alert');
  b.innerHTML = `<div class="grow"><b>${esc(n.title)}</b><span>${esc(n.body)}</span></div><button class="x" data-act="banner-x" aria-label="Dismiss">×</button>`;
  document.body.appendChild(b); try { navigator.vibrate && navigator.vibrate(n.kind === 'alert' || n.kind === 'denied' ? [120, 60, 120] : 80); } catch (e) { }
  clearTimeout(showScanBanner.t); showScanBanner.t = setTimeout(() => { b.remove(); }, 9000);
}
function payCard(m, plan, s, rem) {
  const c = payCfg(); if (!c) return '';
  const pend = claimsOf('pending').find(x => x.memberId === m.id);
  if (pend) return `<section class="card paycard"><h3>Payment sent</h3><p class="sm" style="margin-top:6px">${inr(pend.amount)} · reference ${esc(pend.utr)}. Waiting for the front desk to confirm. You will see it in your notifications.</p></section>`;
  if (!(rem || s.key === 'due' || s.key === 'expired' || (s.key === 'active' && s.left <= 7))) return '';
  const amt = plan.price, url = upiUrl(amt, payNote(m, plan));
  return `<section class="card paycard" id="paycard"><div class="row between"><h3>Pay by UPI</h3><b class="num" style="font-size:24px">${inr(amt)}</b></div>
    <p class="sm mute" style="margin:4px 0 10px">${esc(plan.name)} plan, paid to ${esc(c.name)}. Scan with any UPI app, or tap the button on this phone.</p>
    <div class="payqrimg">${qrSvg(url)}</div>
    <div class="row wrap" style="justify-content:center;margin:12px 0"><a class="btn primary sm" href="${esc(url)}">Open Google Pay, Paytm or another UPI app</a></div>
    <form data-form="claim" data-id="${m.id}" novalidate><div class="field"><label for="clutr">After paying, enter the 12 digit UPI reference</label><input id="clutr" name="utr" inputmode="numeric" maxlength="12" autocomplete="off" placeholder="Shown on the payment screen"></div>
      <div class="field err" id="claimerr" role="alert"></div><button class="btn block" type="submit">I have paid</button></form></section>`;
}
function portalLogin() {
  if (ui.setPin && memberOf(ui.setPin)) return portalSetPin();
  if (ui.forgot) return portalForgot();
  const names = ['Aman Verma', 'Rohit Yadav', 'Simran Kaur', 'Neha Gupta', 'Vikram Chauhan', 'Anjali Mehta'];
  const demo = demoPins();
  const rows = demo ? names.map(n => db.members.find(m => m.name === n)).filter(Boolean).map(m => `
    <button class="item" data-act="portal-pick" data-id="${m.id}">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(m.phone)}</div></div>${statusPill(m)}</button>`).join('') : '';
  return `<div class="phone">
    <div class="card"><h2>Member app</h2><p class="mute" style="margin:6px 0 14px">Your gate pass, attendance, fee date and freeze requests in one place.</p>
      <form data-form="plogin" novalidate>
        <div class="field"><label for="lphone">Mobile number</label><input id="lphone" name="phone" inputmode="numeric" autocomplete="username" maxlength="10" placeholder="10 digit number given to the gym"></div>
        <div class="field"><label for="lpin">PIN</label><input id="lpin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" placeholder="4 to 6 digits"></div>
        <div class="field err" id="lerr" role="alert"></div>
        <button class="btn primary block" type="submit">Log in</button>
        <p style="margin-top:10px;text-align:center"><button class="linkbtn" type="button" data-act="pin-forgot">Forgot PIN?</button></p>
      </form></div>
    <section class="card"><h3 class="card-h">Which PIN do I use?</h3>
      <ol class="help"><li>Your login is the <b>mobile number</b> you gave the gym when you joined.</li>
      <li>The gym sends you a <b>temporary PIN</b> on WhatsApp. You can also ask for it at the front desk.</li>
      <li>The first time you log in, you choose <b>your own PIN</b> (4 to 6 digits). Use that PIN from then on.</li>
      <li>Forgot it? Tap <b>Forgot PIN?</b>. The gym resets it and sends a new temporary PIN.</li></ol>
      <p class="xs mute" style="margin-top:8px">No SMS or OTP is used, so there is nothing to wait for.</p></section>
    ${demo ? `<div class="card"><h3 class="card-h">Try the demo</h3><p class="xs mute" style="margin:-4px 0 10px">Sample members have the temporary PIN <b>1234</b>. Or tap a name to skip login.</p><div class="list">${rows}</div></div>` : ''}</div>`;
}
function portalSetPin() {
  const m = memberOf(ui.setPin);
  return `<div class="phone"><div class="card"><h2>Choose your own PIN</h2><p class="mute" style="margin:6px 0 14px">Hi ${esc(first(m.name))}. The temporary PIN was only for the first login. Pick a PIN only you know.</p>
    <form data-form="psetpin" novalidate>
      <div class="field"><label for="spin">New PIN</label><input id="spin" name="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" placeholder="4 to 6 digits"></div>
      <div class="field"><label for="spin2">Confirm PIN</label><input id="spin2" name="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
      <div class="field err" id="perr" role="alert"></div>
      <button class="btn primary block" type="submit">Save PIN and continue</button>
      <p style="margin-top:10px;text-align:center"><button class="linkbtn" type="button" data-act="pin-back">Cancel</button></p></form></div></div>`;
}
function portalForgot() {
  const gp = String(db.gym.phone || '').replace(/\D/g, '').slice(-10), ph = ui.forgotDone;
  const wa = gp.length === 10 ? `<a class="btn block" target="_blank" rel="noopener" href="${waLink(gp, `Hi, I forgot my PIN for the ${db.gym.name} member app.${ph ? ' My mobile number is ' + ph + '.' : ''} Please send me a new temporary PIN.`)}">Ask the front desk on WhatsApp</a>` : '';
  return `<div class="phone"><div class="card"><h2>Forgot your PIN?</h2>
    ${ph ? `<div class="note" style="margin:12px 0">If ${esc(ph)} is a member number, the front desk has been told. They will send you a new temporary PIN on WhatsApp. For a faster reply, message them yourself.</div>${wa}`
      : `<p class="mute" style="margin:6px 0 14px">The gym resets your PIN and sends you a new temporary PIN. You then choose your own again.</p>
      <form data-form="pforgot" novalidate>
        <div class="field"><label for="fphone">Mobile number</label><input id="fphone" name="phone" inputmode="numeric" maxlength="10" placeholder="Number you gave the gym"></div>
        <div class="field err" id="ferr" role="alert"></div>
        <button class="btn primary block" type="submit">Tell the front desk</button></form>
        <div style="margin-top:10px">${wa}</div>`}
    <p style="margin-top:12px;text-align:center"><button class="linkbtn" type="button" data-act="pin-back">Back to login</button></p></div></div>`;
}
function portalView() {
  if (ui.setPin && memberOf(ui.setPin)) return portalSetPin();
  const m = ui.portal && memberOf(ui.portal);
  if (!m) { ui.portal = null; return portalLogin(); }
  const s = statusOf(m), plan = planOf(m.planId), since = insideSince(m);
  const paused = s.key === 'frozen' || s.key === 'blocked';
  const banner = s.key === 'active' ? ['ok', `Active · valid till ${fmtD(m.exp)}`]
    : s.key === 'due' ? ['warn', `Fee due since ${fmtD(m.exp)}. Pay at the desk`]
    : s.key === 'expired' ? ['bad', `Membership ended ${fmtD(m.exp)}. Renew at the desk`]
    : s.key === 'frozen' ? ['info', `Frozen until ${fmtD(s.until)}`] : ['bad', 'Blocked. Please see the owner'];
  const T = todayStr(), mon = T.slice(0, 7), visits = visitDates(m), n = new Date();
  const hit = [...visits].filter(d => d.startsWith(mon)).length, days = gymDaysSoFar();
  const dim = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(), off = (new Date(n.getFullYear(), n.getMonth(), 1).getDay() + 6) % 7;
  let cal = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="h">${x}</span>`).join('') + '<span></span>'.repeat(off);
  for (let d = 1; d <= dim; d++) {
    const ds = `${mon}-${pad(d)}`, dow = new Date(n.getFullYear(), n.getMonth(), d).getDay();
    const cls = ds > T ? 'fut' : visits.has(ds) ? 'hit' : dow === 0 ? 'off' : 'miss';
    cal += `<span class="d ${cls} ${ds === T ? 'today' : ''}" title="${fmtD(ds)}">${d}</span>`;
  }
  const pays = memberPayments(m).slice(0, 5).map(p => `
    <div class="item"><div class="grow"><div class="t">${esc(planOf(p.planId).name)} plan</div><div class="s">${fmtDY(ymd(new Date(p.t)))} · ${esc(payLabel(p.mode))} · ${esc(p.receipt)}</div></div><b class="num" style="font-size:20px">${inr(p.amount)}</b></div>`).join('') || '<div class="empty">No payments yet.</div>';
  const reqs = db.freezeReqs.filter(r => r.memberId === m.id).map(r => `
    <div class="item"><div class="grow"><div class="t">${r.days} days from ${fmtD(r.from)}</div><div class="s">${esc(r.reason)}</div></div><span class="pill ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}">${r.status}</span></div>`).join('');
  const okPlan = planFreezes(plan), canFreeze = okPlan && s.key === 'active' && !db.freezeReqs.some(r => r.memberId === m.id && r.status === 'pending');
  const why = !okPlan ? freezeWhy(m) : db.freezeReqs.some(r => r.memberId === m.id && r.status === 'pending') ? 'Your request is waiting for the front desk to approve it.'
    : s.key === 'frozen' ? `Your membership is frozen until ${fmtDY(s.until)}.` : 'Only active memberships can be frozen. Pay the pending fee first.';
  const opts = [7, 10, 15, 30].filter(d => d >= db.gym.freezeMin && d <= db.gym.freezeMax).map(d => `<option value="${d}">${d} days</option>`).join('');
  const left = s.left, rem = reminderFor(m), gp = String(db.gym.phone || '').replace(/\D/g, '').slice(-10);
  const remCard = rem ? `<section class="card remcard ${rem.stage === 'overdue' ? 'bad' : rem.stage === 'today' ? 'warn' : 'info'}" aria-label="Fee reminder"><div class="row between"><h3>${esc(reminderTitle(rem))}</h3><b class="num" style="font-size:24px">${inr(pendingAmount(m))}</b></div><p class="sm" style="margin:6px 0 12px">${esc(reminderText(m, rem, true))}</p>${gp.length === 10 ? `<a class="btn sm" target="_blank" rel="noopener" href="${waLink(gp, `Hi, this is ${m.name}. I would like to renew my ${plan.name} membership.`)}">Ask about renewal on WhatsApp</a>` : ''}</section>` : '';
  return `<div class="phone">
    <div class="row">${avatar(m.name, 'lg')}<div class="grow"><h2>Hi, ${esc(first(m.name))}</h2><div class="mute sm">${esc(plan.name)} plan · ${esc(db.gym.name)}</div></div><button class="linkbtn" data-act="portal-out">Log out</button></div>
    ${remCard}
    ${payCard(m, plan, s, rem)}
    <section class="card qrcard" aria-label="Gate pass">
      <span class="qrbanner ${banner[0]}">${esc(banner[1])}</span>
      <div class="qrbox ${paused ? 'paused' : ''}" id="qrbox"><div id="qrsvg"></div>${paused ? `<div class="pause">QR paused while your membership is ${s.key === 'frozen' ? 'frozen' : 'blocked'}</div>` : ''}</div>
      <div class="ring" aria-live="off"><svg viewBox="0 0 26 26"><circle class="bg" cx="13" cy="13" r="10"/><circle class="fg" id="qrring" cx="13" cy="13" r="10" stroke-dasharray="62.83" stroke-dashoffset="0"/></svg><span id="qrcount">New QR in 0:30</span></div>
      <p class="xs mute" style="margin-top:6px">Live QR. It changes every 30 seconds and again after every entry.</p>
      ${since ? `<p class="pill info" style="margin-top:10px">Inside since ${fmtT(since)}</p>` : ''}
      <div class="row wrap" style="justify-content:center;margin-top:12px">${CLOUD ? '' : '<button class="btn sm dark" data-act="portal-scan">Demo: scan me at the owner app gate</button>'}<button class="btn sm" data-act="copytok">Copy code</button></div>
      <div class="xs mute" id="qrtok" style="margin-top:8px;word-break:break-all"></div>
    </section>
    <section class="card" id="notescard">${notesInner(m)}</section>
    <section class="card"><div class="tile-row"><span class="tile-ic">${IC.cal}</span><div class="grow"><h3>Attendance</h3><div class="sm mute">${new Date().toLocaleDateString('en-IN', { month: 'long' })}</div></div><div class="num" style="font-size:30px">${hit} / ${days} <span class="sm mute" style="font-family:var(--font-b)">din</span></div></div>
      <div class="bar-track" style="margin-top:12px"><i style="width:${Math.min(100, Math.round(hit / Math.max(1, days) * 100))}%"></i></div>
      <div class="cal" role="img" aria-label="Days you visited this month">${cal}</div></section>
    <section class="card"><div class="tile-row"><span class="tile-ic">${IC.clock}</span><div class="grow"><h3>Fee date</h3><div class="sm mute">${s.key === 'active' ? (left === 0 ? 'Expires today' : left + ' days left') : s.label}</div></div><div class="num" style="font-size:30px">${fmtD(m.exp)}</div></div>
      <p class="sm mute" style="margin-top:10px">Next fee: ${inr(plan.price)} for the ${esc(plan.name)} plan. Pay at the front desk by Google Pay, Paytm, cash or card.</p></section>
    <section class="card"><div class="tile-row" style="margin-bottom:8px"><span class="tile-ic">${IC.card}</span><h3 class="grow">Payment history</h3></div><div class="list">${pays}</div></section>
    <section class="card"><div class="tile-row"><span class="tile-ic">${IC.card}</span><div class="grow"><h3>App login PIN</h3><div class="sm mute">${m.pinHash ? 'Your own PIN is set' : 'Using the temporary PIN'}</div></div><button class="btn sm" data-act="pin-change">Change PIN</button></div></section>
    <section class="card"><div class="tile-row" style="margin-bottom:12px"><span class="tile-ic">${IC.snow}</span><div class="grow"><h3>Freeze request</h3><div class="sm mute">${okPlan ? `${db.gym.freezeMin} to ${db.gym.freezeMax} days. Your expiry date moves forward.` : `Only on ${esc(freezePlanNames())} plans.`}</div></div></div>
      ${canFreeze ? `<form data-form="freeze" data-id="${m.id}" novalidate>
        <div class="field"><label for="fzfrom">Start date</label><input type="date" id="fzfrom" name="from" min="${T}" value="${addDays(T, 2)}"></div>
        <div class="field"><label for="fzdays">For</label><select id="fzdays" name="days">${opts}</select></div>
        <div class="field"><label for="fzwhy">Reason</label><input id="fzwhy" name="reason" placeholder="Travel, exams, injury"></div>
        <div class="field err" id="fzerr" role="alert"></div>
        <button class="btn primary block" type="submit">Send freeze request</button></form>` : `<div class="note">${esc(why)}</div>`}
      ${reqs ? `<div class="list" style="margin-top:10px">${reqs}</div>` : ''}</section>
  </div>`;
}
function tickPortal() {
  const box = $('#qrbox'); if (!box || !ui.portal) return;
  const m = memberOf(ui.portal); if (!m) return;
  const tok = tokenFor(m);
  if (box.dataset.tok !== tok) { box.dataset.tok = tok; $('#qrsvg').innerHTML = qrSvg(tok); $('#qrtok').textContent = tok; }
  const ns = notesFor(m.id), top = ns[0], seen = (ui.noteSeen = ui.noteSeen || {});
  if (!(m.id in seen)) seen[m.id] = top ? top.id : '';
  else if (top && seen[m.id] !== top.id) {
    const fresh = []; for (const n of ns) { if (n.id === seen[m.id]) break; fresh.push(n); }
    seen[m.id] = top.id; const c = $('#notescard'); if (c) c.innerHTML = notesInner(m);
    const loud = fresh.find(n => n.kind !== 'remind'); if (loud && Date.now() - loud.t < 120000) showScanBanner(loud);
    if (fresh.some(n => n.kind === 'pay' || n.kind === 'in' || n.kind === 'out')) render();   // fee date, QR and status change after a scan or payment
  }
  const left = SLOT - (Date.now() % SLOT), sec = Math.ceil(left / 1000);
  $('#qrcount').textContent = `New QR in 0:${pad(sec)}`;
  $('#qrring').setAttribute('stroke-dashoffset', (62.83 * (1 - left / SLOT)).toFixed(2));
}
