"use strict";
/* Data, seed, and all business rules. Everything the screens do goes through here. */
const KEY = "pulse-gym-demo-v1",
  SLOT = 30000;
let db = null;
const planOf = (id) => db.plans.find((p) => p.id === id);
const memberOf = (id) => db.members.find((m) => m.id === id);

function seed() {
  const now = Date.now(),
    T = todayStr(),
    R = mulberry(11),
    pick = (a) => a[Math.floor(R() * a.length)];
  const plans = [
    {
      id: "m1",
      name: "Monthly",
      days: 30,
      price: 1500,
      perks: ["Gym floor access", "Free fitness assessment"],
    },
    {
      id: "q3",
      name: "Quarterly",
      days: 90,
      price: 4000,
      perks: ["All group classes", "1 diet consult"],
      tag: "Most picked",
    },
    {
      id: "h6",
      name: "Half-yearly",
      days: 180,
      price: 7000,
      perks: ["All group classes", "2 personal training sessions"],
    },
    {
      id: "y1",
      name: "Yearly",
      days: 365,
      price: 12000,
      perks: [
        "All group classes",
        "4 personal training sessions",
        "Freeze up to 30 days",
      ],
    },
  ];
  const P = (id) => plans.find((p) => p.id === id);
  const specs = [
    ["Aman Verma", "M", "m1", 12],
    ["Priya Sharma", "F", "q3", 40],
    ["Rohit Yadav", "M", "m1", 2],
    ["Simran Kaur", "F", "m1", -1],
    ["Karan Singh", "M", "h6", -2],
    ["Neha Gupta", "F", "m1", -19],
    ["Vikram Chauhan", "M", "y1", 215],
    ["Anjali Mehta", "F", "q3", 25],
    ["Pooja Rawat", "F", "m1", "new"],
    ["Harpreet Gill", "M", "q3", "new"],
    ["Sandeep Malik", "M", "m1", "new"],
    ["Isha Arora", "F", "m1", "new"],
    ["Deepak Nair", "M", "m1", 20],
    ["Kavya Reddy", "F", "q3", 61],
    ["Mohit Tyagi", "M", "m1", 27],
    ["Ritu Bansal", "F", "y1", 140],
    ["Arvind Joshi", "M", "h6", 77],
    ["Sneha Kulkarni", "F", "m1", -4],
    ["Gaurav Khanna", "M", "q3", 33],
    ["Tanvi Saxena", "F", "m1", 17],
    ["Yash Choudhary", "M", "h6", -9],
    ["Manpreet Dhillon", "F", "q3", 15],
    ["Nikhil Bhatia", "M", "m1", 24],
    ["Divya Pillai", "F", "y1", 301],
    // recent joiners and renewals, so the 14 day collection chart has a real shape
    ["Rajat Kapoor", "M", "m1", 28],
    ["Lakshmi Iyer", "F", "m1", 27],
    ["Farhan Ali", "M", "q3", 86],
    ["Meghna Das", "F", "m1", 25],
    ["Tarun Grover", "M", "h6", 174],
    ["Bhavna Joshi", "F", "m1", 22],
    ["Ayush Rana", "M", "m1", 21],
    ["Komal Thakur", "F", "q3", 79],
    ["Siddharth Menon", "M", "m1", 18],
    ["Radhika Sood", "F", "y1", 352],
  ];
  const members = specs.map((s, i) => {
    const plan = P(s[2]);
    const exp = s[3] === "new" ? addDays(T, plan.days - 1) : addDays(T, s[3]);
    return {
      id: "M" + String(i + 1).padStart(3, "0"),
      name: s[0],
      gender: s[1],
      phone: "98000" + String(10100 + i * 7),
      planId: plan.id,
      exp,
      joined: addDays(exp, -plan.days * (1 + Math.floor(R() * 3)) + 1),
      secret: Math.floor(R() * 1e9).toString(36) + i,
      qrVer: 1,
      blocked: false,
      freeze: null,
      _p: 0.45 + R() * 0.4,
    };
  });
  members[6].freeze = { from: addDays(T, -2), to: addDays(T, 13), days: 15 };

  let rc = 1000,
    ids = 100;
  const payments = [];
  for (const m of members) {
    const plan = P(m.planId),
      n = Math.round((diffDays(m.exp, m.joined) + 1) / plan.days);
    R(); // one payment for every cycle since joining
    for (let k = 0; k < n; k++) {
      const start = addDays(m.exp, -plan.days * (k + 1) + 1);
      if (start > T) continue;
      const t =
        start === T
          ? Math.max(
              startOfDay() + 60000,
              now - (25 + Math.floor(R() * 200)) * 60000,
            )
          : atDay(start, 7 + Math.floor(R() * 13), Math.floor(R() * 60));
      rc++;
      payments.push({
        id: "P" + ++ids,
        memberId: m.id,
        t,
        amount: plan.price,
        mode: pick([
          "Google Pay",
          "Google Pay",
          "Paytm",
          "Paytm",
          "Cash",
          "Cash",
          "Card",
        ]),
        planId: plan.id,
        days: plan.days,
        receipt: "R-" + rc,
      });
      const lp = payments[payments.length - 1];
      if (isQrPay(lp.mode))
        lp.ref = String(430000000000 + ((rc * 2654435761) % 99999999999)).slice(
          0,
          12,
        );
    }
  }
  payments.sort((a, b) => a.t - b.t);

  const log = [];
  const hour = () => {
    const r = R();
    return r < 0.5
      ? 6 + Math.floor(R() * 3)
      : r < 0.9
        ? 17 + Math.floor(R() * 4)
        : 10 + Math.floor(R() * 6);
  };
  for (let back = 45; back >= 1; back--) {
    const d = addDays(T, -back);
    if (parse(d).getDay() === 0) continue;
    for (const m of members) {
      if (d > m.exp || d < m.joined) continue;
      if (m.freeze && d >= m.freeze.from && d <= m.freeze.to) continue;
      if (R() < m._p) {
        const tin = atDay(d, hour(), Math.floor(R() * 60));
        log.push({
          id: "E" + ++ids,
          t: tin,
          memberId: m.id,
          kind: "in",
          result: "green",
        });
        log.push({
          id: "E" + ++ids,
          t: tin + (50 + Math.floor(R() * 45)) * 60000,
          memberId: m.id,
          kind: "out",
          result: "green",
        });
      }
    }
  }
  for (const i of [12, 13, 14, 15, 16, 19]) {
    // inside right now
    log.push({
      id: "E" + ++ids,
      t: Math.max(
        startOfDay() + 60000,
        now - (8 + Math.floor(R() * 70)) * 60000,
      ),
      memberId: members[i].id,
      kind: "in",
      result: "green",
    });
  }
  for (const i of [1, 7, 18, 21]) {
    // visited earlier today and left
    const tin = now - (110 + Math.floor(R() * 200)) * 60000;
    if (tin > startOfDay() + 60000) {
      log.push({
        id: "E" + ++ids,
        t: tin,
        memberId: members[i].id,
        kind: "in",
        result: "green",
      });
      log.push({
        id: "E" + ++ids,
        t: tin + (45 + Math.floor(R() * 35)) * 60000,
        memberId: members[i].id,
        kind: "out",
        result: "green",
      });
    }
  }
  log.push({
    id: "E" + ++ids,
    t: now - DAY - 3600e3,
    memberId: members[9].id,
    kind: "share",
    result: "red",
    msg: "QR already used",
  });
  log.sort((a, b) => a.t - b.t);

  const alerts = [
    {
      id: "A1",
      t: now - DAY - 3600e3,
      read: true,
      type: "share",
      memberId: members[9].id,
      title: "Card sharing alert: Harpreet Gill",
      body: "The same QR was scanned twice. Entry was denied the second time.",
    },
    {
      id: "A2",
      t: now - 2 * 3600e3,
      read: false,
      type: "lead",
      title: "New trial request: Rahul Mishra",
      body: "From the website. Goal: Weight loss.",
    },
    {
      id: "A3",
      t: now - 5 * 3600e3,
      read: false,
      type: "freeze",
      memberId: members[7].id,
      title: "Freeze request: Anjali Mehta",
      body: "10 days from " + fmtD(addDays(T, 3)) + ". Needs approval.",
    },
  ];
  // two paid-up members who stopped visiting, so the Admin report has someone to follow up
  const quiet = new Set([members[2].id, members[23].id]),
    cut = startOfDay() - 16 * DAY;
  for (let i = log.length - 1; i >= 0; i--)
    if (
      quiet.has(log[i].memberId) &&
      log[i].t >= cut &&
      log[i].t < startOfDay()
    )
      log.splice(i, 1);
  return {
    v: 1,
    gym: {
      name: "VX9 Fitness Club",
      area: "Sector 56, Gurugram",
      phone: "98000 00000",
      graceDays: 3,
      freezeMin: 7,
      freezeMax: 30,
      autoOutHours: 3,
    },
    plans,
    trainers: [
      { name: "Rahul Dev", role: "Strength and Functional Training", years: 9 },
      { name: "Meera Kapoor", role: "Aerobics and Yoga", years: 7 },
      { name: "Jaspreet Bajwa", role: "Bhangra Fitness", years: 6 },
      { name: "Arjun Rao", role: "HIIT and Boxing", years: 8 },
    ],
    classes: [
      {
        name: "Functional Training",
        days: "Mon, Wed, Fri",
        time: "6:30 am",
        trainer: "Rahul Dev",
      },
      {
        name: "Aerobics",
        days: "Tue, Thu, Sat",
        time: "7:00 am",
        trainer: "Meera Kapoor",
      },
      {
        name: "Yoga",
        days: "Mon to Sat",
        time: "8:00 am",
        trainer: "Meera Kapoor",
      },
      { name: "HIIT", days: "Tue, Thu", time: "6:30 pm", trainer: "Arjun Rao" },
      {
        name: "Bhangra Fitness",
        days: "Mon, Wed, Fri",
        time: "7:00 pm",
        trainer: "Jaspreet Bajwa",
      },
    ],
    members: members.map(({ _p, ...m }) => m),
    payments,
    log,
    alerts,
    leads: [
      {
        id: "L1",
        t: now - 2 * 3600e3,
        name: "Rahul Mishra",
        phone: "9810000111",
        goal: "Weight loss",
        slot: "Morning",
        status: "new",
      },
      {
        id: "L2",
        t: now - 26 * 3600e3,
        name: "Ananya Roy",
        phone: "9810000222",
        goal: "Bhangra fitness",
        slot: "Evening",
        status: "new",
      },
      {
        id: "L3",
        t: now - 3 * DAY,
        name: "Mehul Jain",
        phone: "9810000333",
        goal: "Strength",
        slot: "Morning",
        status: "contacted",
      },
      {
        id: "L4",
        t: now - 4 * DAY,
        name: "Sakshi Goel",
        phone: "9810000444",
        goal: "Aerobics",
        slot: "Morning",
        status: "trial",
      },
    ],
    freezeReqs: [
      {
        id: "F1",
        memberId: members[7].id,
        t: now - 5 * 3600e3,
        from: addDays(T, 3),
        days: 10,
        reason: "Travelling to Goa for 10 days",
        status: "pending",
      },
      {
        id: "F0",
        memberId: members[6].id,
        t: now - 4 * DAY,
        from: addDays(T, -2),
        days: 15,
        reason: "Out of town for work",
        status: "approved",
      },
    ],
    seq: { id: ids + 50, receipt: rc, member: members.length },
    demo: { done: {} },
  };
}

function freshSeed() {
  const d = seed();
  db = d;
  syncFeeAlerts();
  let i = 0;
  d.alerts.forEach((a) => {
    if (a.type === "fee") a.t -= (++i * 47 + 20) * 60000;
  });
  d.alerts.sort((a, b) => b.t - a.t);
  return d;
}
function loadDb(hotData) {
  try {
    const r = localStorage.getItem(KEY);
    if (r) {
      const d = JSON.parse(r);
      if (d && d.v === 1) return d;
    }
  } catch (e) {
    /* storage may be blocked */
  }
  if (hotData && hotData.db && hotData.db.v === 1) return hotData.db;
  return freshSeed();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) {
    /* demo still works in memory */
  }
}
function commit() {
  syncFeeAlerts();
  save();
}
function resetDemo() {
  try {
    localStorage.removeItem(KEY);
  } catch (e) {}
  db = freshSeed();
  save();
}
const demoDone = (k) => {
  db.demo.done[k] = true;
};

/* ---------- membership status ---------- */
function statusOf(m, d = todayStr()) {
  if (m.blocked) return { key: "blocked", label: "Blocked" };
  if (m.freeze && d >= m.freeze.from && d <= m.freeze.to)
    return { key: "frozen", label: "Frozen", until: m.freeze.to };
  const left = diffDays(m.exp, d);
  if (left >= 0)
    return {
      key: "active",
      label:
        left === 0
          ? "Expires today"
          : left <= 5
            ? `Expires in ${left}d`
            : "Active",
      left,
    };
  if (-left <= db.gym.graceDays)
    return { key: "due", label: `Fee due · ${-left}d`, left };
  return { key: "expired", label: `Expired · ${-left}d`, left };
}
const pillClass = (s) =>
  ({
    active: "ok",
    due: "warn",
    expired: "bad",
    frozen: "info",
    blocked: "bad",
  })[s.key];
const statusPill = (m) => {
  const s = statusOf(m);
  return `<span class="pill ${pillClass(s)}">${esc(s.label)}</span>`;
};
function lastMove(m) {
  for (let i = db.log.length - 1; i >= 0; i--) {
    const e = db.log[i];
    if (e.memberId === m.id && (e.kind === "in" || e.kind === "out")) return e;
  }
  return null;
}
function insideSince(m) {
  const e = lastMove(m);
  return e && e.kind === "in" && Date.now() - e.t < db.gym.autoOutHours * 3600e3
    ? e.t
    : 0;
}
const insideNow = () => db.members.filter(insideSince);
function visitDates(m) {
  const s = new Set();
  for (const e of db.log)
    if (e.memberId === m.id && e.kind === "in") s.add(ymd(new Date(e.t)));
  return s;
}
const memberPayments = (m) =>
  db.payments.filter((p) => p.memberId === m.id).sort((a, b) => b.t - a.t);
const pendingAmount = (m) => planOf(m.planId).price;

/* ---------- rotating QR ---------- */
function hash(str) {
  // cyrb53
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const slotOf = (t) => Math.floor(t / SLOT);
function tokenFor(m, t = Date.now()) {
  const slot = slotOf(t);
  return `PFC.${m.id}.${m.qrVer}.${slot.toString(36)}.${hash(m.secret + m.id + m.qrVer + slot).slice(0, 8)}`;
}
/* Printed pass: a fixed QR for a card or WhatsApp image. Works for entry and exit until the pass is reset. */
const passToken = (m) =>
  `PFC.${m.id}.S${m.passVer || 0}.pass.${hash(m.secret + m.id + "pass" + (m.passVer || 0)).slice(0, 8)}`;
function verifyToken(token) {
  const p = String(token || "")
    .trim()
    .split(".");
  if (p.length !== 5 || p[0] !== "PFC") return { ok: false, reason: "invalid" };
  const m = memberOf(p[1]);
  if (!m) return { ok: false, reason: "unknown" };
  if (p[2][0] === "S") {
    if (passToken({ ...m, passVer: +p[2].slice(1) }) !== token.trim())
      return { ok: false, reason: "forged", member: m };
    if (+p[2].slice(1) !== (m.passVer || 0))
      return { ok: false, reason: "replaced", member: m };
    return { ok: true, member: m, pass: true };
  }
  const slot = parseInt(p[3], 36),
    ver = +p[2];
  if (hash(m.secret + m.id + ver + slot).slice(0, 8) !== p[4])
    return { ok: false, reason: "forged", member: m };
  if (ver !== m.qrVer) return { ok: false, reason: "renewed", member: m };
  const d = slotOf(Date.now()) - slot;
  if (d > 1 || d < -1) return { ok: false, reason: "expired", member: m };
  return { ok: true, member: m };
}

/* ---------- logs and alerts ---------- */
const logEv = (o) => {
  const e = { id: "E" + ++db.seq.id, t: Date.now(), ...o };
  db.log.push(e);
  return e;
};
const audit = (action, detail = "") => {
  db.audit = db.audit || [];
  db.audit.unshift({ id: "U" + ++db.seq.id, t: Date.now(), action, detail });
  if (db.audit.length > 150) db.audit.length = 150;
};
const addAlert = (o) => {
  const a = { id: "A" + ++db.seq.id, t: Date.now(), read: false, ...o };
  db.alerts.unshift(a);
  return a;
};
const recentAlert = (type, memberId, ms) =>
  db.alerts.some(
    (a) => a.type === type && a.memberId === memberId && Date.now() - a.t < ms,
  );
function syncFeeAlerts() {
  let n = 0;
  for (const m of db.members) {
    const s = statusOf(m);
    if (s.key !== "due" && s.key !== "expired") continue;
    const key = `fee:${m.id}:${m.exp}`;
    if (db.alerts.some((a) => a.key === key)) continue;
    addAlert({
      type: "fee",
      key,
      memberId: m.id,
      title: `Fee expired: ${m.name}`,
      body: `${planOf(m.planId).name} plan ended ${fmtD(m.exp)}. ${inr(pendingAmount(m))} pending.`,
    });
    n++;
  }
  return n;
}

/* ---------- gate scan ---------- */
function processScan(token, mode) {
  const v = verifyToken(token),
    m = v.member;
  const res = (color, title, msg, extra = {}) => ({
    color,
    title,
    msg,
    member: m,
    mode,
    t: Date.now(),
    ...extra,
  });
  if (!v.ok) {
    if (v.reason === "renewed") {
      logEv({
        memberId: m.id,
        kind: "share",
        result: "red",
        msg: "QR already used",
      });
      if (!recentAlert("share", m.id, 5 * 60e3))
        addAlert({
          type: "share",
          memberId: m.id,
          title: `Card sharing alert: ${m.name}`,
          body: "This QR had already been used for entry. A screenshot or shared card is likely.",
        });
      demoDone("share");
      commit();
      return res(
        "red",
        "Card sharing alert",
        "This QR was already used and has been renewed. Do not allow entry. Ask the member to open the live QR on their own phone.",
        { flag: "share" },
      );
    }
    if (v.reason === "replaced") {
      logEv({ memberId: m.id, kind: "denied", result: "red", msg: "Old pass" });
      commit();
      return res(
        "red",
        "Old pass",
        "This printed pass was replaced. Ask the member for the new pass or the live QR in the app.",
      );
    }
    if (v.reason === "expired") {
      logEv({
        memberId: m.id,
        kind: "denied",
        result: "red",
        msg: "QR expired",
      });
      commit();
      return res(
        "red",
        "QR expired",
        "This looks like an old screenshot. The live QR changes every 30 seconds. Ask the member to open it in the app.",
      );
    }
    return res(
      "red",
      "Invalid QR",
      "This code was not issued by " + db.gym.name + ".",
      { member: null },
    );
  }
  const st = statusOf(m),
    since = insideSince(m);
  demoDone("gate");
  if (mode === "out") {
    if (!since) {
      commit();
      return res(
        "info",
        "No check-in found",
        `${m.name} has not entered today, so there is nothing to check out.`,
      );
    }
    logEv({ memberId: m.id, kind: "out", result: "green" });
    m.qrVer++;
    commit();
    return res(
      "green",
      "Checked out",
      `${m.name} stayed ${dur(Date.now() - since)}. See you tomorrow.`,
      { st },
    );
  }
  if (since) {
    logEv({
      memberId: m.id,
      kind: "share",
      result: "red",
      msg: "Already inside",
    });
    m.qrVer++;
    if (!recentAlert("share", m.id, 5 * 60e3))
      addAlert({
        type: "share",
        memberId: m.id,
        title: `Card sharing alert: ${m.name}`,
        body: `Already inside since ${fmtT(since)}, but the card was scanned again.`,
      });
    demoDone("share");
    commit();
    return res(
      "red",
      "Card sharing alert",
      `${m.name} is already inside since ${fmtT(since)}. One card is for one person. Do not allow entry.`,
      { flag: "share", st },
    );
  }
  if (st.key === "blocked") {
    logEv({ memberId: m.id, kind: "denied", result: "red", msg: "Blocked" });
    commit();
    return res(
      "red",
      "Entry band",
      "This member is blocked by management. Please send them to the owner.",
      { st },
    );
  }
  if (st.key === "frozen") {
    logEv({ memberId: m.id, kind: "denied", result: "red", msg: "Frozen" });
    commit();
    return res(
      "red",
      "Membership frozen",
      `Frozen until ${fmtDY(st.until)}. Entry opens again after that date.`,
      { st },
    );
  }
  if (st.key === "expired") {
    logEv({ memberId: m.id, kind: "denied", result: "red", msg: "Expired" });
    commit();
    return res(
      "red",
      "Entry band",
      `Membership ended ${fmtDY(m.exp)} (${-st.left} days ago). Collect the fee at the desk to let them in.`,
      { st, collect: true },
    );
  }
  logEv({
    memberId: m.id,
    kind: "in",
    result: st.key === "due" ? "yellow" : "green",
  });
  m.qrVer++;
  commit();
  if (st.key === "due")
    return res(
      "yellow",
      "Fee due",
      `Membership ended ${fmtDY(m.exp)}. Entry is allowed for ${db.gym.graceDays} grace days. Ask for the fee now.`,
      { st, collect: true },
    );
  return res(
    "green",
    "Welcome, " + first(m.name),
    st.left <= 5
      ? `Fee date is ${fmtDY(m.exp)}. ${st.left === 0 ? "Valid till today." : st.left + " days left."}`
      : `Valid till ${fmtDY(m.exp)}.`,
    { st },
  );
}

/* ---------- fees ---------- */
function collectFee({ memberId, planId, amount, mode, ref }) {
  const m = memberOf(memberId),
    plan = planOf(planId),
    T = todayStr();
  const base = diffDays(m.exp, T) >= -db.gym.graceDays ? m.exp : addDays(T, -1);
  const oldExp = m.exp;
  m.exp = addDays(base, plan.days);
  m.planId = plan.id;
  const p = {
    id: "P" + ++db.seq.id,
    memberId,
    t: Date.now(),
    amount: +amount,
    mode,
    planId: plan.id,
    days: plan.days,
    receipt: "R-" + ++db.seq.receipt,
    oldExp,
  };
  if (ref) p.ref = ref;
  db.payments.push(p);
  db.alerts.forEach((a) => {
    if (a.type === "fee" && a.memberId === memberId) {
      a.done = true;
      a.read = true;
    }
  });
  audit(
    "Fee collected",
    `${inr(p.amount)} from ${m.name} · ${plan.name} · ${payLabel(mode)}`,
  );
  demoDone("fees");
  commit();
  return p;
}
function addMember({ name, phone, gender, planId, mode, amount, ref }) {
  const T = todayStr(),
    plan = planOf(planId);
  const m = {
    id: "M" + String(++db.seq.member).padStart(3, "0"),
    name,
    gender,
    phone,
    planId,
    exp: addDays(T, -1),
    joined: T,
    secret: Math.random().toString(36).slice(2, 10),
    qrVer: 1,
    blocked: false,
    freeze: null,
  };
  db.members.push(m);
  const p = collectFee({
    memberId: m.id,
    planId,
    amount: amount ?? plan.price,
    mode,
    ref,
  });
  audit("Member added", `${name} · ${plan.name}`);
  save();
  return { m, p };
}

/* ---------- freeze ---------- */
function freezeError(m, from, days) {
  const g = db.gym;
  if (!from || !days) return "Choose a start date and the number of days.";
  if (from < todayStr()) return "The freeze cannot start in the past.";
  if (days < g.freezeMin || days > g.freezeMax)
    return `A freeze must be between ${g.freezeMin} and ${g.freezeMax} days.`;
  if (statusOf(m).key !== "active")
    return "Only active memberships can be frozen. Pay the pending fee first.";
  if (db.freezeReqs.some((r) => r.memberId === m.id && r.status === "pending"))
    return "You already have a freeze request waiting for approval.";
  return "";
}
function requestFreeze({ memberId, from, days, reason }) {
  const m = memberOf(memberId);
  db.freezeReqs.unshift({
    id: "F" + ++db.seq.id,
    memberId,
    t: Date.now(),
    from,
    days,
    reason: reason || "No reason given",
    status: "pending",
  });
  addAlert({
    type: "freeze",
    memberId,
    title: `Freeze request: ${m.name}`,
    body: `${days} days from ${fmtD(from)}. Needs approval.`,
  });
  demoDone("freeze");
  commit();
}
function decideFreeze(id, approve) {
  const r = db.freezeReqs.find((x) => x.id === id),
    m = memberOf(r.memberId);
  r.status = approve ? "approved" : "rejected";
  if (approve) {
    m.freeze = { from: r.from, to: addDays(r.from, r.days - 1), days: r.days };
    m.exp = addDays(m.exp, r.days);
  }
  db.alerts.forEach((a) => {
    if (a.type === "freeze" && a.memberId === r.memberId) {
      a.done = true;
      a.read = true;
    }
  });
  audit(
    approve ? "Freeze approved" : "Freeze rejected",
    `${m.name} · ${r.days} days`,
  );
  commit();
}

/* ---------- leads ---------- */
function addLead({ name, phone, email, goal, slot }) {
  const l = {
    id: "L" + ++db.seq.id,
    t: Date.now(),
    name,
    phone,
    goal,
    slot,
    status: "new",
  };
  if (email) l.email = email;
  db.leads.unshift(l);
  addAlert({
    type: "lead",
    title: `New enquiry: ${name}`,
    body: `From the website. Interested in: ${goal}.`,
  });
  demoDone("site");
  commit();
  return l;
}
