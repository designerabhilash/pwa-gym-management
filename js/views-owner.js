"use strict";
/* Owner dashboard: collection, pending dues, live members, charts. */
function ownerView() {
  const T = todayStr(),
    mon = T.slice(0, 7),
    dayOf = (p) => ymd(new Date(p.t));
  const sum = (a) => a.reduce((s, p) => s + p.amount, 0);
  const pay = db.payments,
    tp = pay.filter((p) => dayOf(p) === T),
    yp = pay.filter((p) => dayOf(p) === addDays(T, -1)),
    mp = pay.filter((p) => dayOf(p).startsWith(mon));
  const due = dueMembers(),
    active = db.members.filter((m) => statusOf(m).key === "active");
  const soon = active.filter((m) => statusOf(m).left <= 7),
    live = insideNow().sort((a, b) => insideSince(b) - insideSince(a));
  const series = [],
    labels = [],
    names = [],
    cnts = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(T, -i);
    series.push(sum(pay.filter((p) => dayOf(p) === d)));
    labels.push(String(parse(d).getDate()));
    names.push(
      parse(d).toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    );
    cnts.push(pay.filter((p) => dayOf(p) === d).length);
  }
  const hours = Array(17).fill(0),
    hl = [];
  const from = startOfDay() - 14 * DAY;
  db.log.forEach((e) => {
    if (e.kind === "in" && e.t >= from && e.t < startOfDay()) {
      const h = new Date(e.t).getHours();
      if (h >= 5 && h <= 21) hours[h - 5]++;
    }
  });
  for (let h = 5; h <= 21; h++)
    hl.push(h === 12 ? "12p" : h < 12 ? h + "a" : h - 12 + "p");
  const peak = hours.map((v) => +(v / 12).toFixed(1)),
    peakI = peak.indexOf(Math.max(...peak));
  const mix = db.plans.map((p) => ({
    label: p.name,
    value: db.members.filter((m) => m.planId === p.id).length,
  }));
  const modes = PAY_MODES.map(([k, l]) => ({
    label: l,
    value: sum(mp.filter((p) => p.mode === k)),
  }));
  const T0 = startOfDay(),
    todayLog = db.log.filter(
      (e) => e.t >= T0 && ["in", "denied", "share"].includes(e.kind),
    );
  const cnt = { green: 0, yellow: 0, red: 0 };
  todayLog.forEach((e) => cnt[e.result]++);
  const diff =
    tp.length || yp.length
      ? (sum(tp) >= sum(yp) ? "▲ " : "▼ ") +
        inr(Math.abs(sum(tp) - sum(yp))) +
        " vs yesterday"
      : "No payments yet";
  const alerts = db.alerts
    .filter((a) => !a.done && (a.type === "share" || a.type === "fee"))
    .slice(0, 5);
  return `${deskTabs("owner")}<div class="row between wrap" style="margin-bottom:12px"><div><h2>Owner dashboard</h2><div class="mute sm">${new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} · ${esc(db.gym.name)}</div></div>
    <div class="row"><span class="pill ok">Live · ${fmtT(Date.now())}</span><button class="btn sm" data-act="refresh">Refresh</button></div></div>
  <div class="kpis six" style="margin-bottom:14px">
    <div class="kpi hot"><span class="lab">Today's collection</span><span class="num big">${inr(sum(tp))}</span><span class="sub">${tp.length} payments · ${diff}</span></div>
    <div class="kpi"><span class="lab">Pending dues</span><span class="num big" style="color:var(--bad)">${inr(due.reduce((a, m) => a + pendingAmount(m), 0))}</span><span class="sub">${due.length} members overdue</span></div>
    <div class="kpi"><span class="lab">Live members</span><span class="num big">${live.length}</span><span class="sub">inside right now</span></div>
    <div class="kpi"><span class="lab">This month</span><span class="num big">${inr(sum(mp))}</span><span class="sub">${mp.length} payments</span></div>
    <div class="kpi"><span class="lab">Active members</span><span class="num big">${active.length}</span><span class="sub">of ${db.members.length} total</span></div>
    <div class="kpi"><span class="lab">Expiring in 7 days</span><span class="num big">${soon.length}</span><span class="sub">${inr(soon.reduce((a, m) => a + pendingAmount(m), 0))} to collect</span></div>
  </div>
  <div class="grid g2">
    <section class="card"><div class="card-h"><h3>Collection, last 14 days</h3></div>${barChart(series, labels, { fmt: inr, hi: 13, every: 2, names, info: (i) => [`${cnts[i]} payment${cnts[i] === 1 ? "" : "s"}`] })}</section>
    <section class="card"><div class="card-h"><h3>Busiest hours</h3><span class="pill mute">Avg visits a day</span></div>${barChart(peak, hl, { fmt: (v) => v + " visits", hi: peakI, every: 2, names: hl.map((x) => x.replace("a", " am").replace("p", " pm")), info: () => ["Average per day, last 14 days"] })}</section>
    <section class="card"><div class="card-h"><h3>Live members</h3><span class="pill info">${live.length} inside</span></div>
      <div class="list">${live.map((m) => `<div class="item">${avatar(m.name)}<div class="grow"><div class="t">${esc(m.name)}</div><div class="s">Since ${fmtT(insideSince(m))} · ${dur(Date.now() - insideSince(m))} · ${esc(planOf(m.planId).name)}</div></div><button class="btn sm" data-act="owner-out" data-id="${m.id}">Check out</button></div>`).join("") || '<div class="empty">Nobody inside right now.</div>'}</div></section>
    <div class="stack">
      <section class="card"><div class="card-h"><h3>Gate today</h3></div><div class="row wrap"><span class="pill ok">${cnt.green} welcome</span><span class="pill warn">${cnt.yellow} fee due</span><span class="pill bad">${cnt.red} entry band</span></div>
        <div class="list" style="margin-top:12px">${alerts.map((a) => `<div class="item"><span class="log-dot ${a.type === "share" ? "red" : "yellow"}"></span><div class="grow"><div class="t" style="white-space:normal">${esc(a.title)}</div><div class="s">${ago(a.t)}</div></div></div>`).join("") || '<div class="empty">No alerts.</div>'}</div></section>
      <section class="card"><div class="card-h"><h3>Members by plan</h3></div><div class="row" style="gap:18px">${donut(mix)}<div class="legend">${mix.map((x, i) => `<span><i class="c${i + 1}"></i>${esc(x.label)} <b>${x.value}</b></span>`).join("")}</div></div></section>
      <section class="card"><div class="card-h"><h3>Collected this month by mode</h3></div>${hbars(modes, inr)}</section>
    </div>
  </div>`;
}
