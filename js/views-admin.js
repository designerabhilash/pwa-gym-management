'use strict';
/* Admin: reports, plans and pricing, team and classes, gym settings, activity log, data and account. */
const ADMIN_TABS = [['reports', 'Reports'], ['plans', 'Plans'], ['team', 'Team and classes'], ['website', 'Website'], ['settings', 'Settings'], ['activity', 'Activity'], ['data', 'Data and account']];
const STATUS_LABEL = { active: 'Active', due: 'Fee due', expired: 'Expired', frozen: 'Frozen', blocked: 'Blocked' };
const sumAmt = a => a.reduce((s, p) => s + p.amount, 0);
const intOf = v => /^\d+$/.test(String(v ?? '').trim()) ? +v : NaN;
const fail = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; return false; };
const refCell = v => v ? { text: String(v) } : '';
const csvCell = v => { if (v && typeof v === 'object') return '"=""' + String(v.text).replace(/"/g, '') + '"""'; let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n');
function download(name, text, mime) {
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Download started: ' + name);
  } catch (e) { toast('Downloads are blocked in this view.', true); }
}
const askModal = (title, body, act, id, label) => openModal(`<div class="mh"><h2>${esc(title)}</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:16px">${body}</p><div class="row"><button class="btn danger grow" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button><button class="btn grow" data-act="close">Cancel</button></div>`);

function adminView() {
  const t = ADMIN_TABS.some(x => x[0] === ui.adminTab) ? ui.adminTab : 'reports';
  const body = { reports: adminReports, plans: adminPlans, team: adminTeam, website: adminWebsite, settings: adminSettings, activity: adminActivity, data: adminData }[t]();
  return `${deskTabs('admin')}<div class="row between wrap" style="margin-bottom:12px"><div><h2>Admin</h2><div class="mute sm">${esc(db.gym.name)} · signed in as ${esc(ui.session.email)}</div></div></div>
  <div class="admintabs" role="group" aria-label="Admin sections">${ADMIN_TABS.map(([k, l]) => `<button class="chip" data-act="admin-tab" data-t="${k}" aria-pressed="${t === k}">${l}</button>`).join('')}</div>${body}`;
}

/* ---------- reports ---------- */
function adminReports() {
  const T = todayStr(), dayOf = p => ymd(new Date(p.t)), since = n => addDays(T, -n);
  const cur = db.payments.filter(p => dayOf(p) > since(30)), prev = db.payments.filter(p => dayOf(p) > since(60) && dayOf(p) <= since(30));
  const rc = sumAmt(cur), rp = sumAmt(prev);
  const delta = rp ? `${rc >= rp ? '▲' : '▼'} ${Math.round(Math.abs(rc - rp) / rp * 100)}% vs previous 30 days` : 'No earlier payments to compare';
  const states = db.members.map(m => statusOf(m).key), count = k => states.filter(s => s === k).length;
  const active = count('active'), total = db.members.length, from30 = startOfDay() - 30 * DAY, from14 = startOfDay() - 14 * DAY;
  const ins = db.log.filter(e => e.kind === 'in' && e.t >= from30), perMember = {};
  ins.forEach(e => { perMember[e.memberId] = (perMember[e.memberId] || 0) + 1; });
  const lastIn = {}; db.log.forEach(e => { if (e.kind === 'in') lastIn[e.memberId] = Math.max(lastIn[e.memberId] || 0, e.t); });
  const months = [], now = new Date();
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ key: ymd(d).slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'short' }), full: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + (i === 0 ? ' (so far)' : '') }); }
  const rev = months.map(m => sumAmt(db.payments.filter(p => dayOf(p).startsWith(m.key))));
  const joins = months.map(m => db.members.filter(x => (x.joined || '').startsWith(m.key)).length);
  const monthPays = months.map(m => db.payments.filter(p => dayOf(p).startsWith(m.key)));
  const revInfo = i => {
    const ps = monthPays[i], n = ps.length, L = [`${n} payment${n === 1 ? '' : 's'}${n ? ' · average ' + inr(Math.round(rev[i] / n)) : ''}`];
    if (i > 0) { const pr = rev[i - 1]; L.push(!pr ? (rev[i] ? 'Nothing collected the month before' : 'No change on the month before') : rev[i] === pr ? 'Same as the month before' : `${rev[i] > pr ? 'Up' : 'Down'} ${Math.abs(Math.round((rev[i] - pr) / pr * 100))}% on ${months[i - 1].label}`); }
    const by = PAY_MODES.map(([k, l]) => [l, sumAmt(ps.filter(p => p.mode === k))]).filter(x => x[1]).map(x => `${x[0]} ${inr(x[1])}`);
    if (by.length) L.push(by.join(' · '));
    return L;
  };
  const joinInfo = i => { const f = db.members.filter(x => (x.joined || '').startsWith(months[i].key)); return [(f.length ? f.length + (f.length === 1 ? ' new member: ' : ' new members: ') : '') + (f.length ? f.slice(0, 4).map(x => x.name).join(', ') + (f.length > 4 ? ' and ' + (f.length - 4) + ' more' : '') : 'Nobody joined this month')]; };
  const sixFrom = months[0].key + '-01', six = db.payments.filter(p => dayOf(p) >= sixFrom);
  const byPlan = db.plans.map(p => ({ label: p.name, value: sumAmt(six.filter(x => x.planId === p.id)) }));
  const modes = PAY_MODES.map(([k, l]) => ({ label: l, value: sumAmt(cur.filter(p => p.mode === k)) }));
  const mix = Object.keys(STATUS_LABEL).map(k => ({ label: STATUS_LABEL[k], value: count(k) })).filter(x => x.value);
  const top = db.members.filter(m => perMember[m.id]).sort((a, b) => perMember[b.id] - perMember[a.id]).slice(0, 5);
  const absent = db.members.filter(m => statusOf(m).key === 'active' && (m.joined || '') <= since(14) && (lastIn[m.id] || 0) < from14).sort((a, b) => (lastIn[a.id] || 0) - (lastIn[b.id] || 0));
  const dues = dueMembers();
  return `<div class="kpis six" style="margin-bottom:14px">
    <div class="kpi hot"><span class="lab">Revenue, 30 days</span><span class="num big">${inr(rc)}</span><span class="sub">${delta}</span></div>
    <div class="kpi"><span class="lab">Average payment</span><span class="num big">${inr(cur.length ? Math.round(rc / cur.length) : 0)}</span><span class="sub">${cur.length} payments</span></div>
    <div class="kpi"><span class="lab">New members</span><span class="num big">${db.members.filter(m => (m.joined || '') > since(30)).length}</span><span class="sub">joined in 30 days</span></div>
    <div class="kpi"><span class="lab">Active share</span><span class="num big">${total ? Math.round(active / total * 100) : 0}%</span><span class="sub">${active} of ${total} members</span></div>
    <div class="kpi"><span class="lab">Visits per member</span><span class="num big">${active ? (ins.length / active).toFixed(1) : '0.0'}</span><span class="sub">per active member, 30 days</span></div>
    <div class="kpi"><span class="lab">Outstanding dues</span><span class="num big" style="color:var(--bad)">${inr(dues.reduce((a, m) => a + pendingAmount(m), 0))}</span><span class="sub">${dues.length} members</span></div>
  </div>
  <div class="grid g2">
    <section class="card"><div class="card-h"><h3>Revenue by month</h3><span class="pill mute">Tap a bar</span></div>${barChart(rev, months.map(m => m.label), { fmt: inr, hi: 5, names: months.map(m => m.full), info: revInfo })}</section>
    <section class="card"><div class="card-h"><h3>New members by month</h3></div>${barChart(joins, months.map(m => m.label), { fmt: v => v, hi: 5, names: months.map(m => m.full), info: joinInfo })}</section>
    <section class="card"><div class="card-h"><h3>Member status</h3></div><div class="row" style="gap:18px">${donut(mix)}<div class="legend">${mix.map((x, i) => `<span><i class="c${i + 1}"></i>${esc(x.label)} <b>${x.value}</b></span>`).join('')}</div></div></section>
    <section class="card"><div class="card-h"><h3>Revenue by plan</h3><span class="pill mute">6 months</span></div>${hbars(byPlan, inr)}<h4 style="margin:16px 0 8px">Payment mode, 30 days</h4>${hbars(modes, inr)}</section>
    <section class="card"><div class="card-h"><h3>Most regular members</h3><span class="pill info">30 days</span></div><div class="list">${top.map(m => `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${esc(planOf(m.planId).name)}</div></div><b class="num" style="font-size:20px">${perMember[m.id]} visits</b></div>`).join('') || '<div class="empty">No visits yet.</div>'}</div></section>
    <section class="card"><div class="card-h"><h3>Active but absent</h3><span class="pill ${absent.length ? 'warn' : 'ok'}">${absent.length} members</span></div>
      <p class="sm mute" style="margin-bottom:8px">Paid up, but no visit for 14 days. A friendly message often brings them back.</p>
      <div class="list">${absent.slice(0, 5).map(m => `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">${lastIn[m.id] ? 'Last visit ' + ago(lastIn[m.id]) : 'Has not visited yet'}</div></div><a class="btn sm" target="_blank" rel="noopener" href="${waLink(m.phone, `Hi ${first(m.name)}, we missed you at ${db.gym.name}. Your membership is active till ${fmtDY(m.exp)}. Come in this week!`)}">WhatsApp</a></div>`).join('') || '<div class="empty">Everyone active has visited recently.</div>'}</div></section>
  </div>`;
}

/* ---------- plans ---------- */
function adminPlans() {
  const cards = db.plans.map(p => {
    const n = db.members.filter(m => m.planId === p.id).length, used = n || db.payments.some(x => x.planId === p.id);
    return `<section class="card"><div class="card-h"><h3>${esc(p.name)}</h3>${p.tag ? `<span class="pill info">${esc(p.tag)}</span>` : ''}</div>
      <div class="row" style="align-items:baseline;gap:8px"><span class="num plan-price">${inr(p.price)}</span><span class="mute">for ${p.days} days</span></div>
      <ul class="perks">${(p.perks || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li class="mute" style="list-style:none">No perks listed</li>'}</ul>
      <div class="row between wrap" style="margin-top:14px"><span class="sm mute">${n} members · ${inr(sumAmt(db.payments.filter(x => x.planId === p.id)))} collected</span>
        <span class="row"><button class="btn sm" data-act="plan-edit" data-id="${p.id}">Edit</button>${used || db.plans.length < 2 ? '' : `<button class="btn sm danger" data-act="plan-del" data-id="${p.id}">Delete</button>`}</span></div></section>`;
  }).join('');
  return `<div class="row between wrap" style="margin-bottom:12px"><p class="sm mute" style="max-width:56ch">Plans and prices appear on the public website and at the fee counter. A new price applies to future payments only. Past receipts keep their amount.</p><button class="btn primary" data-act="plan-new">Add plan</button></div><div class="grid g2">${cards}</div>`;
}
function planModal(id) {
  const p = id ? planOf(id) : { name: '', price: '', days: '', perks: [], tag: '' };
  return `<div class="mh"><h2>${id ? 'Edit plan' : 'New plan'}</h2><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="plan" novalidate><input type="hidden" name="id" value="${esc(id || '')}">
    <div class="field"><label for="pn">Plan name</label><input id="pn" name="name" maxlength="24" value="${esc(p.name)}"></div>
    <div class="two"><div class="field"><label for="pp">Price in rupees</label><input id="pp" name="price" inputmode="numeric" value="${esc(p.price)}"></div>
    <div class="field"><label for="pd">Days of access</label><input id="pd" name="days" inputmode="numeric" value="${esc(p.days)}"></div></div>
    <div class="field"><label for="pt">Badge, optional</label><input id="pt" name="tag" maxlength="20" placeholder="Most picked" value="${esc(p.tag || '')}"></div>
    <div class="field"><label for="pk">Perks, one on each line</label><textarea id="pk" name="perks">${esc((p.perks || []).join('\n'))}</textarea></div>
    <div class="field err" id="merr" role="alert"></div>
    <button class="btn primary block" type="submit">${id ? 'Save plan' : 'Add plan'}</button></form>`;
}
FORMS.plan = (f, d) => {
  const name = (d.name || '').trim(), price = intOf(d.price), days = intOf(d.days), tag = (d.tag || '').trim();
  const perks = (d.perks || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 6);
  if (name.length < 2) return fail('merr', 'Enter a plan name.');
  if (db.plans.some(p => p.id !== d.id && p.name.toLowerCase() === name.toLowerCase())) return fail('merr', 'Another plan already has this name.');
  if (!(price >= 1 && price <= 200000)) return fail('merr', 'Enter a price between 1 and 2,00,000 rupees.');
  if (!(days >= 1 && days <= 1095)) return fail('merr', 'Days of access must be between 1 and 1095.');
  if (d.id) {
    const p = planOf(d.id), ch = [];
    if (p.name !== name) ch.push(`name ${p.name} to ${name}`);
    if (p.price !== price) ch.push(`price ${inr(p.price)} to ${inr(price)}`);
    if (p.days !== days) ch.push(`${p.days} to ${days} days`);
    Object.assign(p, { name, price, days, tag: tag || undefined, perks });
    audit('Plan edited', `${name}${ch.length ? ': ' + ch.join(', ') : ''}`);
  } else {
    db.plans.push({ id: 'p' + (++db.seq.id), name, price, days, tag: tag || undefined, perks });
    audit('Plan added', `${name} · ${inr(price)} for ${days} days`);
  }
  commit(); closeModal(); render(); toast('Plan saved');
};
ACT['plan-new'] = () => openModal(planModal(''));
ACT['plan-edit'] = el => openModal(planModal(el.dataset.id));
ACT['plan-del'] = el => { const p = planOf(el.dataset.id); askModal('Delete plan?', `${esc(p.name)} has no members or payments, so nothing else changes. It disappears from the website.`, 'plan-del-yes', p.id, 'Delete plan'); };
ACT['plan-del-yes'] = el => {
  const p = planOf(el.dataset.id);
  if (!p || db.members.some(m => m.planId === p.id) || db.payments.some(x => x.planId === p.id) || db.plans.length < 2) { closeModal(); return toast('This plan is in use and cannot be deleted.', true); }
  db.plans = db.plans.filter(x => x.id !== p.id); audit('Plan deleted', p.name); commit(); closeModal(); render(); toast('Plan deleted');
};

/* ---------- team and classes ---------- */
function adminTeam() {
  return `<div class="grid g2">
  <section class="card"><div class="card-h"><h3>Trainers</h3><button class="btn sm primary" data-act="trainer-new">Add trainer</button></div>
    <div class="list">${db.trainers.map((t, i) => `<div class="item">${avatar(t.name)}<div class="grow"><div class="t">${esc(t.name)}</div><div class="s">${esc(t.role)} · ${t.years} years</div></div><button class="btn sm" data-act="trainer-edit" data-i="${i}">Edit</button></div>`).join('') || '<div class="empty">No trainers yet.</div>'}</div></section>
  <section class="card"><div class="card-h"><h3>Group classes</h3><button class="btn sm primary" data-act="class-new" ${db.trainers.length ? '' : 'disabled'}>Add class</button></div>
    <div class="list">${db.classes.map((c, i) => `<div class="item"><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${esc(c.days)} · ${esc(c.time)} · ${esc(c.trainer)}</div></div><button class="btn sm" data-act="class-edit" data-i="${i}">Edit</button></div>`).join('') || '<div class="empty">No classes yet.</div>'}</div></section></div>
  <p class="sm mute" style="margin-top:12px">Trainers and classes show on the public website and in the WhatsApp class reminders.</p>`;
}
function trainerModal(i) {
  const t = i === '' ? { name: '', role: '', years: '' } : db.trainers[+i];
  return `<div class="mh"><h2>${i === '' ? 'New trainer' : 'Edit trainer'}</h2><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="trainer" novalidate><input type="hidden" name="i" value="${i}">
    <div class="field"><label for="tn">Name</label><input id="tn" name="name" maxlength="40" value="${esc(t.name)}"></div>
    <div class="field"><label for="tr">Speciality</label><input id="tr" name="role" maxlength="50" placeholder="Strength and Functional Training" value="${esc(t.role)}"></div>
    <div class="field"><label for="ty">Years of experience</label><input id="ty" name="years" inputmode="numeric" value="${esc(t.years)}"></div>
    <div class="field err" id="merr" role="alert"></div>
    <div class="row"><button class="btn primary grow" type="submit">Save trainer</button>${i === '' ? '' : `<button class="btn danger" type="button" data-act="trainer-del" data-i="${i}">Remove</button>`}</div></form>`;
}
FORMS.trainer = (f, d) => {
  const name = (d.name || '').trim(), role = (d.role || '').trim(), years = intOf(d.years), isNew = d.i === '';
  if (name.length < 2) return fail('merr', 'Enter the trainer name.');
  if (role.length < 2) return fail('merr', 'Enter the speciality.');
  if (!(years >= 0 && years <= 60)) return fail('merr', 'Years of experience must be between 0 and 60.');
  if (db.trainers.some((t, k) => (isNew || k !== +d.i) && t.name.toLowerCase() === name.toLowerCase())) return fail('merr', 'A trainer with this name already exists.');
  if (isNew) { db.trainers.push({ name, role, years }); audit('Trainer added', name); }
  else { const t = db.trainers[+d.i], old = t.name; db.classes.forEach(c => { if (c.trainer === old) c.trainer = name; }); Object.assign(t, { name, role, years }); audit('Trainer edited', name); }
  commit(); closeModal(); render(); toast('Trainer saved');
};
ACT['trainer-new'] = () => openModal(trainerModal(''));
ACT['trainer-edit'] = el => openModal(trainerModal(el.dataset.i));
ACT['trainer-del'] = el => {
  const t = db.trainers[+el.dataset.i], used = db.classes.filter(c => c.trainer === t.name);
  if (used.length) return fail('merr', `${t.name} still teaches ${used.map(c => c.name).join(', ')}. Change those classes first.`);
  askModal('Remove trainer?', `${esc(t.name)} will no longer appear on the website.`, 'trainer-del-yes', el.dataset.i, 'Remove trainer');
};
ACT['trainer-del-yes'] = el => { const t = db.trainers[+el.dataset.id]; if (!t) return closeModal(); db.trainers.splice(+el.dataset.id, 1); audit('Trainer removed', t.name); commit(); closeModal(); render(); toast('Trainer removed'); };

function classModal(i) {
  const c = i === '' ? { name: '', days: '', time: '', trainer: db.trainers[0].name } : db.classes[+i];
  return `<div class="mh"><h2>${i === '' ? 'New class' : 'Edit class'}</h2><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="class" novalidate><input type="hidden" name="i" value="${i}">
    <div class="field"><label for="cn">Class name</label><input id="cn" name="name" maxlength="30" value="${esc(c.name)}"></div>
    <div class="field"><label for="cd">Days</label><input id="cd" name="days" maxlength="30" placeholder="Mon, Wed, Fri" value="${esc(c.days)}"></div>
    <div class="two"><div class="field"><label for="ct">Time</label><input id="ct" name="time" maxlength="12" placeholder="6:30 am" value="${esc(c.time)}"></div>
    <div class="field"><label for="cr">Trainer</label><select id="cr" name="trainer">${db.trainers.map(t => `<option ${t.name === c.trainer ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div></div>
    <div class="field err" id="merr" role="alert"></div>
    <div class="row"><button class="btn primary grow" type="submit">Save class</button>${i === '' ? '' : `<button class="btn danger" type="button" data-act="class-del" data-i="${i}">Remove</button>`}</div></form>`;
}
FORMS.class = (f, d) => {
  const name = (d.name || '').trim(), days = (d.days || '').trim(), time = (d.time || '').trim(), isNew = d.i === '';
  if (name.length < 2) return fail('merr', 'Enter the class name.');
  if (days.length < 3) return fail('merr', 'Enter the days, for example Mon, Wed, Fri.');
  if (!/^(1[0-2]|0?[1-9])(:[0-5]\d)?\s?(am|pm)$/i.test(time)) return fail('merr', 'Enter the time like 6:30 am.');
  if (!db.trainers.some(t => t.name === d.trainer)) return fail('merr', 'Choose a trainer.');
  const row = { name, days, time: time.toLowerCase(), trainer: d.trainer };
  if (isNew) { db.classes.push(row); audit('Class added', `${name} · ${days} · ${row.time}`); } else { Object.assign(db.classes[+d.i], row); audit('Class edited', name); }
  commit(); closeModal(); render(); toast('Class saved');
};
ACT['class-new'] = () => openModal(classModal(''));
ACT['class-edit'] = el => openModal(classModal(el.dataset.i));
ACT['class-del'] = el => askModal('Remove class?', `${esc(db.classes[+el.dataset.i].name)} will no longer appear on the website.`, 'class-del-yes', el.dataset.i, 'Remove class');
ACT['class-del-yes'] = el => { const c = db.classes[+el.dataset.id]; if (!c) return closeModal(); db.classes.splice(+el.dataset.id, 1); audit('Class removed', c.name); commit(); closeModal(); render(); toast('Class removed'); };

/* ---------- settings ---------- */
function adminSettings() {
  const g = db.gym;
  return `<form class="card" data-form="settings" novalidate style="max-width:640px">
    <div class="card-h"><h3>Gym details</h3></div>
    <div class="field"><label for="gn">Gym name</label><input id="gn" name="name" maxlength="40" value="${esc(g.name)}"></div>
    <div class="field"><label for="ga">Area</label><input id="ga" name="area" maxlength="60" value="${esc(g.area)}"></div>
    <div class="field"><label for="gp">Front desk phone</label><input id="gp" name="phone" inputmode="tel" maxlength="20" value="${esc(g.phone)}"></div>
    <div class="card-h" style="margin-top:18px"><h3>Rules</h3></div>
    <div class="two"><div class="field"><label for="gg">Grace days after expiry</label><input id="gg" name="graceDays" inputmode="numeric" value="${g.graceDays}"></div>
    <div class="field"><label for="go">Auto check-out after hours</label><input id="go" name="autoOutHours" inputmode="numeric" value="${g.autoOutHours}"></div></div>
    <div class="two"><div class="field"><label for="gf">Shortest freeze, days</label><input id="gf" name="freezeMin" inputmode="numeric" value="${g.freezeMin}"></div>
    <div class="field"><label for="gx">Longest freeze, days</label><input id="gx" name="freezeMax" inputmode="numeric" value="${g.freezeMax}"></div></div>
    <p class="sm mute" style="margin-bottom:12px">Grace days keep the gate yellow, not red, after a fee expires. The freeze limits apply to member requests.</p>
    <div class="field err" id="serr" role="alert"></div>
    <button class="btn primary" type="submit">Save settings</button></form>`;
}
FORMS.settings = (f, d) => {
  const name = (d.name || '').trim(), area = (d.area || '').trim(), phone = (d.phone || '').trim();
  const grace = intOf(d.graceDays), out = intOf(d.autoOutHours), fmin = intOf(d.freezeMin), fmax = intOf(d.freezeMax);
  if (name.length < 2) return fail('serr', 'Enter the gym name.');
  if (area.length < 2) return fail('serr', 'Enter the area.');
  if (!/^[0-9 +()-]{6,20}$/.test(phone)) return fail('serr', 'Enter a valid phone number.');
  if (!(grace >= 0 && grace <= 14)) return fail('serr', 'Grace days must be between 0 and 14.');
  if (!(out >= 1 && out <= 12)) return fail('serr', 'Auto check-out must be between 1 and 12 hours.');
  if (!(fmin >= 1 && fmin <= 30)) return fail('serr', 'The shortest freeze must be between 1 and 30 days.');
  if (!(fmax >= fmin && fmax <= 180)) return fail('serr', 'The longest freeze must be at least the shortest, and at most 180.');
  const g = db.gym, next = { name, area, phone, graceDays: grace, autoOutHours: out, freezeMin: fmin, freezeMax: fmax };
  const labels = { name: 'name', area: 'area', phone: 'phone', graceDays: 'grace days', autoOutHours: 'auto check-out', freezeMin: 'shortest freeze', freezeMax: 'longest freeze' };
  const ch = Object.keys(next).filter(k => g[k] !== next[k]).map(k => labels[k]);
  if (!ch.length) return toast('Nothing changed');
  Object.assign(g, next); audit('Settings changed', ch.join(', ')); commit(); render(); toast('Settings saved');
};

/* ---------- activity ---------- */
function adminActivity() {
  const a = (db.audit || []).slice(0, 60);
  return `<section class="card"><div class="card-h"><h3>Activity log</h3><span class="pill mute">${a.length ? 'Latest ' + a.length : 'Empty'}</span></div>
  <p class="sm mute" style="margin-bottom:8px">Who changed what. Sign-ins, fee collection, plan and setting changes are recorded here.</p>
  <div class="list">${a.map(e => `<div class="item"><span class="log-dot yellow" style="background:var(--accent)"></span><div class="grow"><div class="t" style="white-space:normal">${esc(e.action)}</div><div class="s" style="white-space:normal">${esc(e.detail || '')}</div></div><span class="sm mute" title="${esc(new Date(e.t).toLocaleString('en-IN'))}">${ago(e.t)}</span></div>`).join('') || '<div class="empty">Nothing recorded yet. Changes you make will appear here.</div>'}</div></section>`;
}

/* ---------- data and account ---------- */
function adminData() {
  const a = acc();
  return monthlyCard() + `<div class="grid g2">
  <section class="card"><div class="card-h"><h3>Export</h3></div><p class="sm mute" style="margin-bottom:12px">Spreadsheet files that open in Excel or Google Sheets.</p>
    <div class="row wrap"><button class="btn" data-act="export" data-k="members">Members CSV</button><button class="btn" data-act="export" data-k="payments">Payments CSV</button><button class="btn" data-act="export" data-k="leads">Leads CSV</button></div></section>
  <section class="card"><div class="card-h"><h3>Backup and restore</h3></div><p class="sm mute" style="margin-bottom:12px">One file holds every member, payment, plan and setting, plus the owner sign-in (a scrambled password, never the password itself). It also lets you sign in on a new phone. Keep it private: it holds each member's QR secret.</p>
    <div class="row wrap"><button class="btn primary" data-act="backup">Download backup</button><label class="btn" for="restorefile" style="cursor:pointer">Restore from file</label><input id="restorefile" type="file" accept=".json,application/json" data-change="restore" class="hide"></div></section>
  <form class="card" data-form="chpw" novalidate><div class="card-h"><h3>Owner account</h3></div>
    <p class="sm" style="margin-bottom:12px"><b>${esc(a.name)}</b><br><span class="mute">${esc(a.email)}</span></p>
    <div class="field"><label for="cpw0">Current password</label><input id="cpw0" name="cur" type="password" autocomplete="current-password"></div>
    <div class="field"><label for="cpw1">New password</label><input id="cpw1" name="pw" type="password" autocomplete="new-password"></div>
    <div class="field"><label for="cpw2">Confirm new password</label><input id="cpw2" name="pw2" type="password" autocomplete="new-password"></div>
    <div class="field err" id="cerr" role="alert"></div>
    <button class="btn primary" type="submit">Change password</button></form>
  <section class="card"><div class="card-h"><h3>Session</h3></div><p class="sm mute" style="margin-bottom:12px">Sign out when you leave the front desk. The recovery code from sign up still works if you forget the password.</p><button class="btn" data-act="signout">Sign out</button></section></div>`;
}
ACT['admin-tab'] = el => { ui.adminTab = el.dataset.t; render(); };
ACT.export = el => {
  const k = el.dataset.k, d = ymd(new Date());
  if (k === 'members') download(`members-${d}.csv`, toCsv([['ID', 'Name', 'Phone', 'Gender', 'Plan', 'Joined', 'Expiry', 'Status'], ...db.members.map(m => [m.id, m.name, m.phone, m.gender, planOf(m.planId)?.name, m.joined, m.exp, STATUS_LABEL[statusOf(m).key]])]), 'text/csv');
  if (k === 'payments') download(`payments-${d}.csv`, toCsv([['Receipt', 'Date', 'Member', 'Plan', 'Amount', 'Paid by', 'Reference'], ...db.payments.slice().sort((a, b) => b.t - a.t).map(p => [p.receipt, ymd(new Date(p.t)), memberOf(p.memberId)?.name, planOf(p.planId)?.name, p.amount, payLabel(p.mode), refCell(p.ref)])]), 'text/csv');
  if (k === 'leads') download(`leads-${d}.csv`, toCsv([['Date', 'Name', 'Phone', 'Email', 'Interested in', 'Slot', 'Status'], ...db.leads.map(l => [ymd(new Date(l.t)), l.name, l.phone, l.email || '', l.goal, l.slot, l.status])]), 'text/csv');
  audit('Export', k + ' CSV'); save();
};
ACT.backup = () => { download(`${(db.gym.name || 'gym').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup-${ymd(new Date())}.json`, JSON.stringify({ ...db, owner: acc() || undefined, exportedAt: Date.now() }), 'application/json'); audit('Backup downloaded'); save(); };
function backupError(d) {
  if (!d || typeof d !== 'object' || d.v !== 1) return 'That file is not a backup from this app.';
  for (const k of ['members', 'payments', 'plans', 'log', 'alerts', 'leads', 'freezeReqs', 'trainers', 'classes']) if (!Array.isArray(d[k])) return 'The backup is missing its ' + k + ' list.';
  if (!d.gym || typeof d.gym !== 'object' || !d.seq || !d.demo) return 'The backup is incomplete.';
  if (!d.plans.length || !d.members.length) return 'The backup has no plans or members.';
  if (d.members.some(m => !m || !m.id || !m.name || !d.plans.some(p => p.id === m.planId))) return 'A member in the backup points to a missing plan.';
  return '';
}
CHANGE.restore = el => {
  const f = el.files[0]; if (!f) return;
  if (f.size > 5e6) { el.value = ''; return toast('That file is too large to be a backup.', true); }
  const r = new FileReader();
  r.onload = () => {
    try { const d = JSON.parse(r.result), err = backupError(d); if (err) return toast(err, true); ui.pending = d; openModal(`<div class="mh"><h2>Restore this backup?</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:12px">${esc(d.gym.name || 'Backup')} · ${d.members.length} members · ${d.payments.length} payments${d.exportedAt ? ' · saved ' + ago(d.exportedAt) : ''}</p><p style="margin-bottom:16px">It replaces everything in the app right now.</p><div class="row"><button class="btn primary grow" data-act="restore-yes">Restore</button><button class="btn grow" data-act="close">Cancel</button></div>`); }
    catch (e) { toast('That file is not a valid backup.', true); }
  };
  r.onerror = () => toast('Could not read that file.', true);
  r.readAsText(f); el.value = '';
};
ACT['restore-yes'] = () => {
  const d = ui.pending; ui.pending = null; if (!d || backupError(d)) return closeModal();
  delete d.exportedAt; delete d.owner; db = d; db.audit = db.audit || []; audit('Backup restored', `${db.members.length} members`);
  commit(); closeModal(); ui.gate.sel = db.members[0].id; render(); toast('Backup restored');
};
FORMS.chpw = async (f, d) => {
  const a = acc(), err = t => fail('cerr', t);
  if (!cryptoOk()) return err('Secure password change is not available in this browser.');
  const pe = pwError(d.pw || ''); if (!d.cur) return err('Enter your current password.');
  if (pe) return err(pe);
  if (d.pw !== d.pw2) return err('The two new passwords do not match.');
  const btn = $('button[type=submit]', f); btn.disabled = true;
  let ok = false; try { ok = await derive(d.cur, a.salt) === a.hash; } catch (e) { }
  if (!ok) { btn.disabled = false; return err('The current password is not correct.'); }
  if (d.pw === d.cur) { btn.disabled = false; return err('Choose a password that is different from the current one.'); }
  const salt = b64e(rnd(16)); saveAcc({ ...a, salt, hash: await derive(d.pw, salt) });
  audit('Password changed'); save(); render(); toast('Password changed');
};

/* ---------- monthly report: new members and fees paid by Google Pay or Paytm QR ---------- */
function monthOptions() {
  const out = [], now = new Date();
  for (let i = 0; i < 12; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push({ key: ymd(d).slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + (i === 0 ? ' (so far)' : '') }); }
  return out;
}
function monthReport(month, filter) {
  const dayOf = p => ymd(new Date(p.t)), inMonth = d => (d || '').startsWith(month);
  const byMember = {}; db.payments.forEach(p => { (byMember[p.memberId] = byMember[p.memberId] || []).push(p); });
  Object.values(byMember).forEach(a => a.sort((x, y) => x.t - y.t));
  const rows = [], newIds = new Set(db.members.filter(m => inMonth(m.joined)).map(m => m.id));
  const keep = p => filter === 'all' || isQrPay(p.mode);
  db.payments.filter(p => inMonth(dayOf(p))).forEach(p => {
    const first = byMember[p.memberId][0] === p, isNew = newIds.has(p.memberId) && first;
    if (isNew || keep(p)) rows.push({ t: p.t, type: isNew ? 'New member' : 'Fee renewal', m: memberOf(p.memberId), p });
  });
  newIds.forEach(id => { if (!rows.some(r => r.m.id === id)) { const f = (byMember[id] || [])[0]; rows.push({ t: f ? f.t : atDay(memberOf(id).joined, 12, 0), type: 'New member', m: memberOf(id), p: f || null }); } });
  rows.sort((a, b) => a.t - b.t);
  const qr = rows.filter(r => r.p && isQrPay(r.p.mode));
  return { rows, newCount: newIds.size, qr, total: rows.reduce((a, r) => a + (r.p ? r.p.amount : 0), 0), gp: sumAmt(qr.filter(r => r.p.mode === 'Google Pay').map(r => r.p)), pt: sumAmt(qr.filter(r => r.p.mode === 'Paytm').map(r => r.p)) };
}
function monthlyCard() {
  const opts = monthOptions(), month = opts.some(o => o.key === ui.repMonth) ? ui.repMonth : opts[0].key, filter = ui.repFilter === 'all' ? 'all' : 'qr';
  const r = monthReport(month, filter);
  return `<section class="card" style="margin-bottom:14px"><div class="card-h"><h3>Monthly report</h3><span class="pill info">CSV</span></div>
  <p class="sm mute" style="margin-bottom:12px">New members and fee payments for one month, ready for Excel or Google Sheets.</p>
  <div class="two"><div class="field"><label for="repm">Month</label><select id="repm" data-change="rep-month">${opts.map(o => `<option value="${o.key}" ${o.key === month ? 'selected' : ''}>${o.label}</option>`).join('')}</select></div>
  <div class="field"><label for="repf">Fees</label><select id="repf" data-change="rep-filter"><option value="qr" ${filter === 'qr' ? 'selected' : ''}>Google Pay + Paytm QR</option><option value="all" ${filter === 'all' ? 'selected' : ''}>All payments</option></select></div></div>
  <div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:12px">
    <div class="kpi"><span class="lab">New members</span><span class="num big">${r.newCount}</span></div>
    <div class="kpi"><span class="lab">Rows in file</span><span class="num big">${r.rows.length}</span></div>
    <div class="kpi"><span class="lab">Google Pay QR</span><span class="num big">${inr(r.gp)}</span></div>
    <div class="kpi"><span class="lab">Paytm QR</span><span class="num big">${inr(r.pt)}</span></div></div>
  <button class="btn primary block" data-act="month-csv" ${r.rows.length ? '' : 'disabled'}>Download CSV</button>${r.rows.length ? '' : '<p class="sm mute" style="margin-top:8px">Nothing to export for this month.</p>'}</section>`;
}
CHANGE['rep-month'] = el => { ui.repMonth = el.value; render(); };
CHANGE['rep-filter'] = el => { ui.repFilter = el.value; render(); };
ACT['month-csv'] = () => {
  const opts = monthOptions(), month = opts.some(o => o.key === ui.repMonth) ? ui.repMonth : opts[0].key, filter = ui.repFilter === 'all' ? 'all' : 'qr';
  const r = monthReport(month, filter);
  const head = ['Date', 'Type', 'Member ID', 'Name', 'Mobile', 'Gender', 'Plan', 'Amount (INR)', 'Paid by', 'Reference or UTR', 'Receipt', 'Joined on', 'Valid till'];
  const rows = r.rows.map(x => [ymd(new Date(x.t)), x.type, x.m.id, x.m.name, x.m.phone, x.m.gender, planOf(x.p ? x.p.planId : x.m.planId)?.name, x.p ? x.p.amount : '', x.p ? payLabel(x.p.mode) : '', refCell(x.p && x.p.ref), x.p ? x.p.receipt : '', x.m.joined, x.m.exp]);
  const slug = (db.gym.name || 'gym').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  download(`${slug}-members-and-fees-${month}.csv`, '\ufeff' + toCsv([head, ...rows]), 'text/csv;charset=utf-8');
  audit('Monthly report exported', `${month} · ${filter === 'qr' ? 'Google Pay and Paytm QR' : 'all modes'} · ${r.rows.length} rows`); save();
};

/* ---------- website content and brand ---------- */
function adminWebsite() {
  const c = siteCfg(), pipe = (a, k1, k2) => a.map(x => `${x[k1]} | ${x[k2] || ''}`).join('\n');
  return `<form class="card" data-form="site" novalidate style="max-width:680px">
    <div class="card-h"><h3>Public website</h3><button type="button" class="btn sm" data-act="go" data-to="website">View website</button></div>
    <p class="sm mute" style="margin-bottom:12px">What visitors read before they enquire. Type {min_price}, {min_days}, {freeze_min}, {freeze_max}, {hours} or {phone} and the app fills in your live numbers.</p>
    <div class="field"><label>Brand colour</label><div class="swatches">${BRAND_COLORS.map(([hex, name]) => `<label class="sw"><input type="radio" name="accent" value="${hex}" ${hex === c.accent ? 'checked' : ''}><i style="background:${hex}"></i>${name}</label>`).join('')}</div></div>
    <label class="row" style="margin-bottom:8px"><input type="checkbox" name="annOn" ${c.announce.on ? 'checked' : ''} style="width:20px;height:20px"><span>Show the announcement bar</span></label>
    <div class="field"><label for="wann">Announcement</label><input id="wann" name="annText" maxlength="120" value="${esc(c.announce.text)}"></div>
    <div class="field"><label for="whead">Headline</label><input id="whead" name="headline" maxlength="40" value="${esc(c.headline)}"></div>
    <div class="field"><label for="wsub">Short description</label><textarea id="wsub" name="sub" maxlength="200">${esc(c.sub)}</textarea></div>
    <div class="field"><label for="whours">Opening hours</label><input id="whours" name="hours" maxlength="60" value="${esc(c.hours)}"></div>
    <div class="field"><label for="waddr">Full address, for the map link</label><input id="waddr" name="address" maxlength="120" value="${esc(c.address)}" placeholder="${esc(db.gym.name + ', ' + db.gym.area)}"></div>
    <div class="two"><div class="field"><label for="wmail">Email, optional</label><input id="wmail" name="email" type="email" maxlength="60" value="${esc(c.email)}"></div>
    <div class="field"><label for="wsince">Running since, year</label><input id="wsince" name="since" inputmode="numeric" maxlength="4" value="${c.since}"></div></div>
    <div class="field"><label for="wfeat">Why join, one per line as Title | detail</label><textarea id="wfeat" name="features" style="min-height:130px">${esc(pipe(c.features, 't', 'd'))}</textarea></div>
    <div class="field"><label for="wfaq">Questions, one per line as Question | Answer</label><textarea id="wfaq" name="faqs" style="min-height:170px">${esc(pipe(c.faqs, 'q', 'a'))}</textarea></div>
    <div class="field err" id="werr" role="alert"></div>
    <div class="row wrap"><button class="btn primary" type="submit">Save website</button><button class="btn" type="button" data-act="site-reset">Restore the starter text</button></div></form>`;
}
function parsePipe(text, a, b, min, max, lenA, lenB, label) {
  const rows = String(text || '').split('\n').map(x => x.trim()).filter(Boolean), out = [];
  if (rows.length < min || rows.length > max) return { err: `${label}: use ${min === max ? min : min + ' to ' + max} lines.` };
  for (const r of rows) {
    const i = r.indexOf('|'), x = (i < 0 ? r : r.slice(0, i)).trim(), y = i < 0 ? '' : r.slice(i + 1).trim();
    if (x.length < 2 || x.length > lenA) return { err: `${label}: each title must be 2 to ${lenA} characters.` };
    if (y.length > lenB) return { err: `${label}: "${x.slice(0, 20)}" is too long. Keep the detail under ${lenB} characters.` };
    if (b === 'a' && !y) return { err: `${label}: add an answer after the | for "${x.slice(0, 24)}".` };
    out.push({ [a]: x, [b]: y });
  }
  return { rows: out };
}
FORMS.site = (f, d) => {
  const e = t => fail('werr', t), since = intOf(d.since), yr = new Date().getFullYear();
  const headline = (d.headline || '').trim(), sub = (d.sub || '').trim(), hours = (d.hours || '').trim(), email = (d.email || '').trim();
  if (headline.length < 3) return e('Enter a headline.');
  if (sub.length < 10) return e('Write a short description of at least 10 characters.');
  if (hours.length < 3) return e('Enter the opening hours.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return e('That email address does not look right.');
  if (!(since >= 1980 && since <= yr)) return e(`Running since must be a year between 1980 and ${yr}.`);
  if (!BRAND_COLORS.some(x => x[0] === d.accent)) return e('Choose a brand colour.');
  const ann = (d.annText || '').trim(); if (d.annOn && ann.length < 3) return e('Write the announcement, or switch the bar off.');
  const feat = parsePipe(d.features, 't', 'd', 3, 6, 40, 120, 'Why join'); if (feat.err) return e(feat.err);
  const faq = parsePipe(d.faqs, 'q', 'a', 0, 8, 100, 300, 'Questions'); if (faq.err) return e(faq.err);
  db.site = { announce: { on: !!d.annOn, text: ann }, headline, sub, hours, address: (d.address || '').trim(), email, since, accent: d.accent, features: feat.rows, faqs: faq.rows };
  audit('Website updated', `${headline} · ${BRAND_COLORS.find(x => x[0] === d.accent)[1]}`); commit(); render(); toast('Website saved');
};
ACT['site-reset'] = () => askModal('Restore the starter text?', 'Your headline, questions and colour on the website go back to the starter version. Plans, classes and coaches stay as they are.', 'site-reset-yes', 'x', 'Restore');
ACT['site-reset-yes'] = () => { delete db.site; audit('Website restored to starter text'); commit(); closeModal(); render(); toast('Website restored'); };
