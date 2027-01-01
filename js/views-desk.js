'use strict';
/* Reception: gate scanner, fees and dues, members, leads, freeze requests, alerts. */
const dueMembers = () => db.members.filter(m => ['due', 'expired'].includes(statusOf(m).key)).sort((a, b) => a.exp.localeCompare(b.exp));

function deskTabs(cur) {
  const t = [['owner', 'Dashboard'], ['gate', 'Gate'], ['fees', 'Fees and dues', dueMembers().length], ['members', 'Members'],
    ['leads', 'Leads', db.leads.filter(l => l.status === 'new').length], ['requests', 'Freeze requests', db.freezeReqs.filter(r => r.status === 'pending').length], ['admin', 'Admin']];
  return `<nav class="subtabs" aria-label="Owner app sections">${t.map(([k, l, n]) =>
    `<button class="subtab" data-act="go" data-to="${k}" ${cur === k ? 'aria-current="page"' : ''}>${l}${n ? `<span class="n">${n}</span>` : ''}</button>`).join('')}</nav>`;
}

/* ---------- gate ---------- */
function resultPanel(r) {
  if (!r) return `<div class="res idle"><div class="scanline"><svg viewBox="0 0 100 100"><path d="M10 30V14a4 4 0 0 1 4-4h16M70 10h16a4 4 0 0 1 4 4v16M90 70v16a4 4 0 0 1-4 4H70M30 90H14a4 4 0 0 1-4-4V70"/><rect x="28" y="28" width="16" height="16" rx="2"/><rect x="56" y="28" width="16" height="16" rx="2"/><rect x="28" y="56" width="16" height="16" rx="2"/><path d="M56 58h6v6h-6zM66 66h6v6h-6z"/></svg></div>
    <h3>Ready to scan</h3><p class="mute">Green means welcome, yellow means fee due, red means entry band.</p>
    <p class="sm" style="max-width:34ch">No camera on this phone? Tap the button to send the selected member's QR to the scanner.</p>
    <div class="row wrap" style="justify-content:center">${CLOUD ? '' : '<button class="btn primary" data-act="scan-live">Scan sample member</button>'}${camSupported() ? '<button class="btn" data-act="cam-start">Use camera</button>' : ''}</div></div>`;
  const m = r.member, kick = { green: 'Entry allowed', yellow: 'Entry allowed · fee due', red: r.flag === 'share' ? 'Do not allow entry' : 'Entry band', info: 'Note' }[r.color];
  return `<div class="res ${r.color} pop" role="status" aria-live="assertive">
    <span class="kick">${kick}</span>
    <h2>${esc(r.title)}</h2>
    ${m ? `<div class="who">${avatar(m.name)}<div><b>${esc(m.name)}</b><div class="sm" style="opacity:.85">${esc(planOf(m.planId).name)} · valid till ${fmtD(m.exp)}</div></div></div>` : ''}
    <p class="msg">${esc(r.msg)}</p>
    ${r.note && m ? `<div class="notified"><b>Member notified in the app</b><span>${esc(r.note.title)} · ${esc(r.note.body)}</span></div>` : ''}
    <div class="acts">${r.note && m ? `<button class="btn" data-act="wa-note" data-id="${r.note.id}">Send on WhatsApp</button>` : ''}${r.collect && m ? `<button class="btn dark" data-act="fee-modal" data-id="${m.id}">Collect ${inr(pendingAmount(m))}</button>` : ''}<button class="btn" data-act="gate-clear">Next member</button></div>
  </div>`;
}
function gateView() {
  const g = ui.gate, T = startOfDay();
  const inside = insideNow().sort((a, b) => insideSince(b) - insideSince(a));
  const today = db.log.filter(e => e.t >= T && ['in', 'denied', 'share'].includes(e.kind));
  const c = { green: 0, yellow: 0, red: 0 }; today.forEach(e => c[e.result]++);
  const feed = db.log.filter(e => e.kind !== 'out' || e.t >= T).slice(-8).reverse().map(e => {
    const m = memberOf(e.memberId); if (!m) return '';
    const what = { in: 'Entered', out: 'Left', denied: 'Denied · ' + (e.msg || ''), share: 'Card sharing · ' + (e.msg || '') }[e.kind];
    return `<div class="item"><span class="log-dot ${e.kind === 'out' ? '' : e.result}"></span><div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(what)}</div></div><span class="xs mute">${fmtT(e.t)}</span></div>`;
  }).join('') || '<div class="empty">No scans yet.</div>';
  const opts = [...db.members].sort((a, b) => a.name.localeCompare(b.name)).map(m => `<option value="${m.id}" ${m.id === g.sel ? 'selected' : ''}>${esc(m.name)} · ${esc(statusOf(m).label)}</option>`).join('');
  const nm = n => db.members.find(m => m.name === n);
  const scen = [['g', 'Active', 'Aman Verma'], ['g', 'Expiring soon', 'Rohit Yadav'], ['y', 'Fee due', 'Simran Kaur'], ['r', 'Expired', 'Neha Gupta'], ['v', 'Frozen', 'Vikram Chauhan']]
    .filter(s => nm(s[2])).map(s => `<button class="chip ${s[0]}" data-act="scenario" data-id="${nm(s[2]).id}">${s[1]} · ${esc(first(s[2]))}</button>`).join('');
  const share = nm('Pooja Rawat');
  return `${deskTabs('gate')}
  <div class="gate">
    <div class="stack">
      <div class="row between wrap"><div class="seg" role="group" aria-label="Gate mode: choose Entry or Exit, then scan"><button data-act="gate-mode" data-mode="in" aria-pressed="${g.mode === 'in'}">Entry</button><button data-act="gate-mode" data-mode="out" aria-pressed="${g.mode === 'out'}">Exit</button></div>
        <div class="chips"><span class="pill ok">${c.green} green</span><span class="pill warn">${c.yellow} yellow</span><span class="pill bad">${c.red} red</span></div></div>
      ${g.cam ? '<div class="card camcard"><video id="cam" playsinline muted></video><div class="row between" style="margin-top:10px"><span class="sm mute">Hold the member QR in front of the camera</span><button class="btn sm" data-act="cam-stop">Stop camera</button></div></div>' : ''}
      ${resultPanel(g.last)}
      <section class="card"><h3 class="card-h">${CLOUD ? 'Scanner' : 'Demo scanner'}</h3>
        <p class="sm mute" style="margin-bottom:12px">${CLOUD ? "Use the camera to read the QR on the member's phone, or paste the code below." : "A real gate camera reads the QR on the member's phone. Here you can send a member's QR to the scanner yourself."}</p>
        ${CLOUD ? (camSupported() ? '<div class="row wrap"><button class="btn primary sm" data-act="cam-start">Use camera</button></div>' : '') : `<div class="field"><label for="demosel">Member</label><select id="demosel" data-change="demosel">${opts}</select></div>
        <div class="row wrap"><button class="btn primary sm" data-act="scan-live">Scan live QR</button>${camSupported() ? '<button class="btn sm" data-act="cam-start">Use camera</button>' : ''}<button class="btn sm" data-act="scan-old">Scan old screenshot</button><button class="btn sm" data-act="scan-again">Scan same QR again</button></div>
        <h4 style="margin:16px 0 8px">One tap scenarios</h4><div class="chips">${scen}${share ? `<button class="chip r" data-act="scenario-share" data-id="${share.id}">Card sharing · ${esc(first(share.name))}</button>` : ''}</div>`}
      </section>
      <form class="card" data-form="scan" novalidate><div class="field" style="margin:0 0 10px"><label for="tok">Scanner input</label><input id="tok" name="tok" autocomplete="off" placeholder="Scan or paste a QR code, for example PFC.M001..."></div><button class="btn primary block" type="submit">Scan</button></form>
    </div>
    <div class="stack">
      <section class="card"><div class="card-h"><h3>Inside now</h3><span class="num" style="font-size:28px">${inside.length}</span></div>
        <div class="list">${inside.slice(0, 5).map(m => `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">Since ${fmtT(insideSince(m))}</div></div><span class="xs mute">${dur(Date.now() - insideSince(m))}</span></div>`).join('') || '<div class="empty">Nobody inside.</div>'}</div></section>
      <section class="card"><h3 class="card-h">Recent scans</h3><div class="list">${feed}</div></section>
    </div>
  </div>`;
}

/* ---------- fees ---------- */
function feesView() {
  const due = dueMembers();
  const soon = db.members.filter(m => { const s = statusOf(m); return s.key === 'active' && s.left <= 7; }).sort((a, b) => a.exp.localeCompare(b.exp));
  const T = todayStr(), todayPay = db.payments.filter(p => ymd(new Date(p.t)) === T);
  const row = (m, urgent) => {
    const s = statusOf(m), msg = `Hi ${first(m.name)}, your ${db.gym.name} membership ${s.key === 'active' ? 'ends on' : 'ended on'} ${fmtDY(m.exp)}. You can renew at the front desk (${planOf(m.planId).name} plan, ${inr(pendingAmount(m))}). Thank you!`;
    return `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(planOf(m.planId).name)} · ends ${fmtD(m.exp)} · ${inr(pendingAmount(m))}</div></div>
      <span class="pill ${pillClass(s)}">${esc(s.label)}</span>
      <a class="btn sm" href="${waLink(m.phone, msg)}" target="_blank" rel="noopener" aria-label="Remind ${esc(m.name)} on WhatsApp">WhatsApp</a>
      <button class="btn sm ${urgent ? 'primary' : ''}" data-act="fee-modal" data-id="${m.id}">Collect</button></div>`;
  };
  return `${deskTabs('fees')}
  ${claimsCard()}
  ${remindersCard()}
  <div class="kpis" style="margin-bottom:14px">
    <div class="kpi hot"><span class="lab">Pending dues</span><span class="num big">${inr(due.reduce((a, m) => a + pendingAmount(m), 0))}</span><span class="sub">${due.length} members</span></div>
    <div class="kpi"><span class="lab">Collected today</span><span class="num big">${inr(todayPay.reduce((a, p) => a + p.amount, 0))}</span><span class="sub">${todayPay.length} payments</span></div>
    <div class="kpi"><span class="lab">Expiring in 7 days</span><span class="num big">${soon.length}</span><span class="sub">Remind them early</span></div>
  </div>
  <div class="grid g2">
    <section class="card"><h3 class="card-h">Fee expired</h3><div class="list">${due.map(m => row(m, true)).join('') || '<div class="empty">Everyone is paid up.</div>'}</div></section>
    <div class="stack">
      <section class="card"><h3 class="card-h">Expiring soon</h3><div class="list">${soon.map(m => row(m, false)).join('') || '<div class="empty">Nothing expiring this week.</div>'}</div></section>
      <section class="card"><h3 class="card-h">Latest payments</h3><div class="list">${[...db.payments].sort((a, b) => b.t - a.t).slice(0, 6).map(p => { const m = memberOf(p.memberId); return `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(p.receipt)} · ${esc(payLabel(p.mode))}${viaQr(p) ? ' <span class="pill ok">QR</span>' : ''} · ${ago(p.t)}</div></div><b class="num" style="font-size:20px">${inr(p.amount)}</b></div>`; }).join('')}</div></section>
    </div>
  </div>`;
}
function claimsCard() {
  const cl = claimsOf('pending'); if (!cl.length) return '';
  return `<section class="card" id="claims" style="margin-bottom:14px;border-left:6px solid var(--g-warn)"><div class="card-h"><div><h3>QR payments to confirm</h3><div class="sm mute">Members say they paid. Match each one with your ${esc(payCfg() && payCfg().provider !== 'UPI' ? payCfg().provider : 'UPI')} history.</div></div><span class="pill warn">${cl.length}</span></div>
    <div class="list">${cl.map(c => { const m = memberOf(c.memberId); return `<div class="item" style="flex-wrap:wrap">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)} · ${inr(c.amount)}</div><div class="s">${esc(planOf(c.planId).name)} · Ref ${esc(c.utr)} · ${ago(c.t)}</div></div><button class="btn sm primary" data-act="claim-yes" data-id="${c.id}">Confirm</button><button class="btn sm" data-act="claim-no" data-id="${c.id}">Not received</button></div>`; }).join('')}</div></section>`;
}
function remindersCard() {
  const L = reminderList(), todo = L.filter(x => !sentAt(x.r)), T = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const tone = x => x.r.stage === 'overdue' ? 'bad' : x.r.stage === 'today' ? 'warn' : 'info';
  const rows = L.map(x => { const t = sentAt(x.r);
    return `<div class="item">${avatar(x.m.name)}<div class="grow"><div class="t">${esc(x.m.name)}</div><div class="s" style="white-space:normal"><span class="pill ${tone(x)}">${esc(reminderTitle(x.r))}</span><div style="margin-top:4px">${inr(pendingAmount(x.m))}${t > 0 ? ` · opened ${fmtT(t)}` : t < 0 ? ' · skipped' : ''}</div></div></div>
      <button class="btn sm ${t ? '' : 'primary'}" data-act="remind-send" data-id="${x.m.id}" aria-label="${t ? 'Remind again' : 'Remind'} ${esc(x.m.name)} on WhatsApp">${t ? 'Again' : 'WhatsApp'}</button></div>`; }).join('');
  const total = todo.reduce((a, x) => a + pendingAmount(x.m), 0), ph = String(db.gym.ownerPhone || '').replace(/\D/g, '');
  return `<section class="card" id="reminders" style="margin-bottom:14px"><div class="card-h"><div><h3>Fee reminders for today</h3><div class="sm mute">${T}</div></div><span class="pill ${todo.length ? 'warn' : 'ok'}">${todo.length ? todo.length + ' to send' : 'All done'}</span></div>
    <p class="sm mute" style="margin-bottom:12px">Members also see these in their app. A reminder goes out ${remindBefore()} days before, 1 day before and on the day the fee ends, then every ${remindEvery()} days after.</p>
    <div class="row wrap" style="margin-bottom:12px"><button class="btn primary" data-act="remind-queue" ${todo.length ? '' : 'disabled'}>Send all on WhatsApp${todo.length ? ' · ' + todo.length : ''}</button><button class="btn" data-act="owner-digest">Send me today's summary${ph ? '' : ' (add my number)'}</button></div>
    ${todo.length ? `<div class="sm mute" style="margin-bottom:8px">${inr(total)} to collect from these members.</div>` : ''}
    <div class="list">${rows || '<div class="empty">Nobody needs a reminder today.</div>'}</div></section>`;
}
function feePreview(m, planId) {
  const plan = planOf(planId), T = todayStr();
  const base = diffDays(m.exp, T) >= -db.gym.graceDays ? m.exp : addDays(T, -1);
  return fmtDY(addDays(base, plan.days));
}
function feeModal(id) {
  const m = memberOf(id), plan = planOf(m.planId);
  return `<div class="mh"><div><h2>Collect fee</h2><div class="mute sm">${esc(m.name)} · ${statusOf(m).label}</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="fee" data-id="${m.id}" novalidate>
    <div class="field"><label for="feeplan">Plan</label><select id="feeplan" name="planId" data-change="feeplan" data-id="${m.id}">${db.plans.map(p => `<option value="${p.id}" ${p.id === plan.id ? 'selected' : ''}>${esc(p.name)} · ${p.days} days · ${inr(p.price)}</option>`).join('')}</select></div>
    <div class="field"><label for="feeamt">Amount received (₹)</label><input id="feeamt" name="amount" type="number" min="0" step="1" value="${plan.price}"></div>
    <div class="field"><label for="feemode">Paid by</label><select id="feemode" name="mode">${payOptions('Google Pay')}</select></div>
    <div class="field"><label for="feeref">UPI reference or UTR, optional</label><input id="feeref" name="ref" maxlength="30" autocomplete="off" placeholder="12 digit number from the payment screen"></div>
    ${payCfg() ? '<button class="btn block" type="button" data-act="fee-qr" data-id="' + m.id + '" style="margin-bottom:12px">Show payment QR for this amount</button>' : ''}
    <div class="note" id="feeprev" style="margin-bottom:14px">New expiry date: <b>${feePreview(m, plan.id)}</b></div>
    <button class="btn primary block" type="submit">Collect and renew</button>
  </form>`;
}
function qrPayModal(id, planId, amount) {
  const m = memberOf(id), plan = planOf(planId), c = payCfg(), note = payNote(m, plan);
  return `<div class="mh"><div><h2>Pay by QR</h2><div class="mute sm">${esc(m.name)} · ${esc(plan.name)}</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="payqrimg">${qrSvg(upiUrl(amount, note))}</div>
  <div style="text-align:center;margin:10px 0 14px"><div class="num big">${inr(amount)}</div><div class="sm">Scan with Google Pay, Paytm or any UPI app</div><div class="sm mute">Pays ${esc(c.name)} · ${esc(c.upi)}</div><div class="xs mute" style="margin-top:6px">Note on the payment: <b>${esc(note)}</b></div></div>
  <div class="field"><label for="qrutr">UPI reference, 12 digits <span class="opt">optional</span></label><input id="qrutr" inputmode="numeric" maxlength="12" autocomplete="off" placeholder="From the member's payment screen"></div>
  <div class="field err" id="qrerr" role="alert"></div>
  <div class="row"><button class="btn primary grow" data-act="qr-paid" data-id="${m.id}" data-plan="${plan.id}" data-amt="${amount}">Payment received</button><button class="btn" data-act="fee-modal" data-id="${m.id}">Back</button></div>
  <p class="xs mute" style="margin-top:10px">Tap Payment received only after the money shows in your ${esc(c.provider === 'UPI' ? 'UPI' : c.provider)} app.</p>`;
}
function receiptModal(p) {
  const m = memberOf(p.memberId), plan = planOf(p.planId);
  const msg = `Hi ${first(m.name)}, we received ${inr(p.amount)} (${p.receipt}) for your ${plan.name} plan at ${db.gym.name}. Valid till ${fmtDY(m.exp)}. Thank you!`;
  return `<div class="mh"><div><span class="pill ok">Payment received</span><h2 style="margin-top:8px">${esc(p.receipt)}</h2></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="list">
    <div class="item"><div class="grow s">Member</div><b>${esc(m.name)}</b></div>
    <div class="item"><div class="grow s">Plan</div><b>${esc(plan.name)} · ${plan.days} days</b></div>
    <div class="item"><div class="grow s">Amount</div><b>${inr(p.amount)} by ${esc(payLabel(p.mode))}</b></div>${p.ref ? `<div class="item"><div class="grow s">Reference</div><b>${esc(p.ref)}</b></div>` : ''}
    <div class="item"><div class="grow s">Date</div><b>${fmtDY(ymd(new Date(p.t)))}, ${fmtT(p.t)}</b></div>
    <div class="item"><div class="grow s">Valid till</div><b>${fmtDY(m.exp)}</b></div>
  </div>
  ${m.pin0 ? `<div class="note" style="margin-top:14px"><b>Member app login</b><div class="xs" style="margin:4px 0 8px">Mobile ${esc(m.phone)} · temporary PIN <b>${esc(m.pin0)}</b></div><button class="btn sm" data-act="pin-send" data-id="${m.id}">Send login details on WhatsApp</button></div>` : ''}
  <div class="row wrap" style="margin-top:16px"><a class="btn primary" href="${waLink(m.phone, msg)}" target="_blank" rel="noopener">Send on WhatsApp</a><button class="btn" data-act="close">Done</button></div>`;
}

/* ---------- members ---------- */
function memberRows() {
  const q = ui.q.trim().toLowerCase(), f = ui.filter;
  const list = db.members.filter(m => {
    const k = statusOf(m).key;
    if (f === 'inside' ? !insideSince(m) : f === 'due' ? !['due', 'expired'].includes(k) : f !== 'all' && k !== f) return false;
    return !q || m.name.toLowerCase().includes(q) || m.phone.includes(q);
  }).sort((a, b) => a.name.localeCompare(b.name));
  return list.map(m => `<button class="item" data-act="member-open" data-id="${m.id}">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(m.phone)} · ${esc(planOf(m.planId).name)} · ends ${fmtD(m.exp)}</div></div>${insideSince(m) ? '<span class="pill info">Inside</span>' : ''}${statusPill(m)}</button>`).join('') || '<div class="empty">No member matches.</div>';
}
function membersView() {
  const fs = [['all', 'All'], ['active', 'Active'], ['due', 'Fee due'], ['frozen', 'Frozen'], ['inside', 'Inside now']];
  return `${deskTabs('members')}
  <section class="card"><div class="row between wrap" style="margin-bottom:12px"><h3>${db.members.length} members</h3><button class="btn primary sm" data-act="add-member">Add member</button></div>
    <div class="field"><label for="memq">Search</label><input id="memq" type="search" data-input="memq" placeholder="Name or mobile number" value="${esc(ui.q)}"></div>
    <div class="chips" style="margin-bottom:8px">${fs.map(([k, l]) => `<button class="chip" data-act="mem-filter" data-f="${k}" aria-pressed="${ui.filter === k}">${l}</button>`).join('')}</div>
    <div class="list" id="memlist">${memberRows()}</div></section>`;
}
function memberModal(id) {
  const m = memberOf(id), plan = planOf(m.planId), s = statusOf(m), since = insideSince(m);
  const visits = db.log.filter(e => e.memberId === m.id && e.kind === 'in').slice(-4).reverse().map(e => `<div class="item"><div class="grow s">${fmtDY(ymd(new Date(e.t)))}</div><b>${fmtT(e.t)}</b></div>`).join('') || '<div class="empty">No visits yet.</div>';
  const pays = memberPayments(m).slice(0, 3).map(p => `<div class="item"><div class="grow s">${fmtDY(ymd(new Date(p.t)))} · ${esc(payLabel(p.mode))}</div><b>${inr(p.amount)}</b></div>`).join('');
  return `<div class="mh"><div class="row">${avatar(m.name, 'lg')}<div><h2>${esc(m.name)}</h2><div class="mute sm">${esc(m.phone)} · ${m.id}</div></div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="chips" style="margin-bottom:12px">${statusPill(m)}<span class="pill mute">${esc(plan.name)}</span><span class="pill mute">Ends ${fmtDY(m.exp)}</span>${since ? `<span class="pill info">Inside since ${fmtT(since)}</span>` : ''}</div>
  <div class="row wrap" style="margin-bottom:16px"><button class="btn primary sm" data-act="fee-modal" data-id="${m.id}">Collect fee</button>
    <a class="btn sm" href="${waLink(m.phone, `Hi ${first(m.name)}, this is ${db.gym.name}.`)}" target="_blank" rel="noopener">WhatsApp</a>
    <button class="btn sm" data-act="renew-qr" data-id="${m.id}">Reset QR</button>
    <button class="btn sm ${m.blocked ? '' : 'danger'}" data-act="block" data-id="${m.id}">${m.blocked ? 'Unblock entry' : 'Block entry'}</button></div>
  <div class="note" style="text-align:center;margin-bottom:16px"><div class="qrbox" style="width:170px;padding:9px;margin-bottom:8px">${qrSvg(passToken(m))}</div><b>Printed pass</b><div class="xs">Works for entry and exit. Send it on WhatsApp or print it on a card.</div><button class="btn sm" style="margin-top:8px" data-act="copypass" data-id="${m.id}">Copy pass code</button></div>
  ${appLoginBlock(m)}
  <h4 style="margin-bottom:6px">Recent visits</h4><div class="list" style="margin-bottom:14px">${visits}</div>
  <h4 style="margin-bottom:6px">Payments</h4><div class="list">${pays}</div>`;
}
function addMemberModal(lead) {
  return `<div class="mh"><div><h2>Add member</h2><div class="mute sm">Takes the first fee and gives a QR instantly</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="member" ${lead ? `data-lead="${lead.id}"` : ''} novalidate>
    <div class="field"><label for="mname">Full name</label><input id="mname" name="name" autocomplete="off" value="${esc(lead ? lead.name : '')}"></div>
    <div class="field"><label for="mphone">Mobile number</label><input id="mphone" name="phone" inputmode="numeric" maxlength="10" value="${esc(lead ? lead.phone : '')}"></div>
    <div class="field"><label for="mgender">Gender</label><select id="mgender" name="gender"><option value="F">Female</option><option value="M">Male</option></select></div>
    <div class="field"><label for="mplan">Plan</label><select id="mplan" name="planId">${db.plans.map(p => `<option value="${p.id}">${esc(p.name)} · ${inr(p.price)}</option>`).join('')}</select></div>
    <div class="field"><label for="mmode">Paid by</label><select id="mmode" name="mode">${payOptions('Google Pay')}</select></div>
    <div class="field"><label for="mref">UPI reference or UTR, optional</label><input id="mref" name="ref" maxlength="30" autocomplete="off" placeholder="12 digit number from the payment screen"></div>
    <div class="field err" id="merr" role="alert"></div>
    <button class="btn primary block" type="submit">Add member and collect fee</button></form>`;
}

/* ---------- leads ---------- */
const LEAD = { new: 'New', contacted: 'Contacted', trial: 'Trial booked', converted: 'Joined', lost: 'Lost' };
function leadsView() {
  const f = ui.leadFilter, list = db.leads.filter(l => f === 'all' || l.status === f);
  const chips = ['all', ...Object.keys(LEAD)].map(k => `<button class="chip" data-act="lead-filter" data-f="${k}" aria-pressed="${f === k}">${k === 'all' ? 'All' : LEAD[k]} ${k === 'all' ? db.leads.length : db.leads.filter(l => l.status === k).length}</button>`).join('');
  const cards = list.map(l => `<article class="card"><div class="row">${avatar(l.name)}<div class="grow"><div class="t" style="font-weight:700">${esc(l.name)}</div><div class="s mute sm">${esc(l.phone)} · ${ago(l.t)}</div></div><span class="pill ${l.status === 'new' ? 'info' : l.status === 'converted' ? 'ok' : l.status === 'lost' ? 'mute' : 'warn'}">${LEAD[l.status]}</span></div>
    <p class="sm" style="margin:10px 0">${esc(l.goal)} · prefers ${esc(l.slot.toLowerCase())}${l.email ? ' · ' + esc(l.email) : ''}</p>
    <div class="row wrap"><select class="btn sm" data-change="leadstatus" data-id="${l.id}" aria-label="Lead status for ${esc(l.name)}">${Object.entries(LEAD).map(([k, v]) => `<option value="${k}" ${k === l.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <a class="btn sm" href="${waLink(l.phone, `Hi ${first(l.name)}, thanks for your interest in ${db.gym.name}. When can you visit for your free trial?`)}" target="_blank" rel="noopener">WhatsApp</a>
      ${l.status !== 'converted' ? `<button class="btn sm primary" data-act="lead-convert" data-id="${l.id}">Make member</button>` : ''}</div></article>`).join('') || '<div class="card empty">No leads here.</div>';
  return `${deskTabs('leads')}<div class="chips" style="margin-bottom:12px">${chips}</div><div class="grid g2">${cards}</div>`;
}

/* ---------- freeze requests ---------- */
function requestsView() {
  const pend = db.freezeReqs.filter(r => r.status === 'pending'), hist = db.freezeReqs.filter(r => r.status !== 'pending');
  const card = r => {
    const m = memberOf(r.memberId);
    return `<article class="card"><div class="row">${avatar(m.name)}<div class="grow"><div class="t" style="font-weight:700">${esc(m.name)}</div><div class="sm mute">${ago(r.t)}</div></div><span class="pill warn">Waiting</span></div>
      <p style="margin:10px 0 4px"><b>${r.days} days</b> from ${fmtDY(r.from)}</p><p class="sm mute">${esc(r.reason)}</p>
      <p class="note" style="margin:10px 0">Approving moves the expiry from ${fmtD(m.exp)} to ${fmtD(addDays(m.exp, r.days))}. Entry stays red during the freeze.</p>
      <div class="row"><button class="btn primary grow" data-act="fz-yes" data-id="${r.id}">Approve</button><button class="btn grow" data-act="fz-no" data-id="${r.id}">Reject</button></div></article>`;
  };
  return `${deskTabs('requests')}<div class="grid g2">${pend.map(card).join('') || '<div class="card empty">No requests waiting.</div>'}
    <section class="card"><h3 class="card-h">History</h3><div class="list">${hist.map(r => { const m = memberOf(r.memberId); return `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${r.days} days from ${fmtD(r.from)}</div></div><span class="pill ${r.status === 'approved' ? 'ok' : 'bad'}">${r.status}</span></div>`; }).join('') || '<div class="empty">Nothing yet.</div>'}</div></section></div>`;
}

/* ---------- alerts ---------- */
function alertsModal() {
  const rows = db.alerts.filter(a => !a.done).slice(0, 14).map(a => {
    const go = { fee: ['fee-modal', 'Collect'], share: ['member-open', 'View member'], pin: ['member-open', 'Reset PIN'], freeze: ['go-requests', 'Review'], lead: ['go-leads', 'Open'], digest: ['go-fees', 'Open reminders'], claim: ['go-fees', 'Confirm'] }[a.type];
    return `<div class="item" style="align-items:flex-start"><span class="log-dot ${a.type === 'share' ? 'red' : a.type === 'pin' || a.type === 'fee' || a.type === 'digest' || a.type === 'claim' ? 'yellow' : ''}" style="margin-top:6px;${a.read ? 'opacity:.35' : ''}"></span><div class="grow"><div class="t" style="white-space:normal">${esc(a.title)}</div><div class="s" style="white-space:normal">${esc(a.body)} · ${ago(a.t)}</div></div><button class="btn sm" data-act="alert-go" data-type="${a.type}" data-id="${a.memberId || ''}">${go[1]}</button></div>`;
  }).join('') || '<div class="empty">No alerts. All clear.</div>';
  return `<div class="mh"><div><h2>Alerts</h2><div class="mute sm">Fee reminders, card sharing, freeze requests and new leads</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="list">${rows}</div><div class="row" style="margin-top:14px"><button class="btn sm" data-act="alerts-read">Mark all as read</button></div>`;
}
