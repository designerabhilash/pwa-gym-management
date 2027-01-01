"use strict";
/* Online mode: owner accounts, shared data and member PIN login through Supabase.
   Everything here runs only when js/config.js has a project URL and key (CLOUD in util.js).

   How the data moves
   - The owner app keeps the whole gym in one JSON document (db) and saves it to the gyms table through owner_save.
     Two owner devices can edit at once: a conflict is merged (merge3) instead of overwritten.
   - Members are not Supabase users. They log in with mobile + PIN through functions that check the PIN on the server.
   - The owner app writes a small per-member copy (member_view) that the member app reads.
   - Members' requests (freeze, QR payment, forgot PIN, website enquiry) arrive as events that the owner app picks up. */

const SB_SES = "vx9-sb-session",
  SB_GYM = "vx9-gym-code",
  SB_GID = "vx9-gym-id",
  SB_MEM = "vx9-member",
  SB_BASE = "vx9-sync-base",
  SB_SEEN = "vx9-seen",
  SB_READ = "vx9-notes-read",
  SB_START = "vx9-start-choice";
const LS = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
  json(k) {
    try {
      return JSON.parse(localStorage.getItem(k) || "null");
    } catch (e) {
      return null;
    }
  },
};

/* ---------- HTTP, auth, RPC ---------- */
async function sbHttp(path, { method = "GET", body, token } = {}) {
  const r = await fetch(CLOUD.url + path, {
    method,
    headers: {
      apikey: CLOUD.key,
      Authorization: "Bearer " + (token || CLOUD.key),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  if (!r.ok) {
    const e = new Error(
      (j && (j.msg || j.message || j.error_description || j.error)) ||
        "HTTP " + r.status,
    );
    e.status = r.status;
    e.body = j;
    e.code = j && (j.error_code || j.code);
    throw e;
  }
  return j;
}
const isNet = (e) => !e || e.status === undefined; // fetch itself failed: offline
function sbStore(j) {
  if (!j || !j.access_token) return null;
  const s = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at:
      j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
    user: j.user || (LS.json(SB_SES) || {}).user,
  };
  LS.set(SB_SES, JSON.stringify(s));
  return s;
}
let refreshing = null;
async function sbToken() {
  let s = LS.json(SB_SES);
  if (!s) return null;
  if (s.expires_at * 1000 - Date.now() > 60000) return s.access_token;
  if (!refreshing)
    refreshing = sbHttp("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: s.refresh_token },
    })
      .then((j) => sbStore(j))
      .finally(() => {
        refreshing = null;
      });
  try {
    const n = await refreshing;
    return n ? n.access_token : null;
  } catch (e) {
    if (e.status >= 400 && e.status < 500) {
      LS.del(SB_SES);
      return null;
    }
    throw e;
  }
}
async function rpc(fn, args, anon) {
  const token = anon ? null : await sbToken();
  if (!anon && !token) {
    const e = new Error("Signed out");
    e.status = 401;
    e.signedOut = true;
    throw e;
  }
  try {
    return await sbHttp("/rest/v1/rpc/" + fn, {
      method: "POST",
      body: args || {},
      token,
    });
  } catch (e) {
    if (!anon && e.status === 401) e.signedOut = true;
    throw e;
  }
}
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/* ---------- merging two versions of the gym (used when two devices saved at once) ---------- */
const jeq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
function mergeList(b, l, s) {
  const key = (x) =>
    x && typeof x === "object" && x.id !== undefined
      ? "i:" + x.id
      : "j:" + JSON.stringify(x);
  const bm = new Map((b || []).map((x) => [key(x), x])),
    sm = new Map(s.map((x) => [key(x), x]));
  const out = new Map(s.map((x) => [key(x), x]));
  for (const x of l) {
    const k = key(x);
    if (!out.has(k)) {
      out.set(k, x);
      continue;
    }
    const base = bm.get(k),
      srv = sm.get(k);
    if (jeq(srv, base)) out.set(k, x); // only this device changed it
  }
  let arr = [...out.values()];
  const timed =
    arr.length > 1 && arr.every((x) => x && typeof x.t === "number");
  if (timed) {
    const asc =
      s.length > 1
        ? s[0].t <= s[s.length - 1].t
        : l.length > 1
          ? l[0].t <= l[l.length - 1].t
          : false;
    arr.sort((p, q) => (asc ? p.t - q.t : q.t - p.t));
  }
  return arr;
}
function merge3(b, l, s) {
  if (jeq(l, b)) return s;
  if (jeq(s, b)) return l;
  if (Array.isArray(l) && Array.isArray(s))
    return mergeList(Array.isArray(b) ? b : [], l, s);
  if (isObj(l) && isObj(s)) {
    const o = {},
      bb = isObj(b) ? b : {};
    for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
      if (!(k in l)) {
        o[k] = s[k];
        continue;
      } // a device that never had the key
      if (!(k in s)) {
        o[k] = l[k];
        continue;
      }
      if (
        typeof l[k] === "number" &&
        typeof s[k] === "number" &&
        (k === "id" || k === "receipt" || k === "member" || k === "evSeen")
      ) {
        o[k] = Math.max(l[k], s[k]);
        continue;
      }
      o[k] = merge3(bb[k], l[k], s[k]);
    }
    return o;
  }
  return l; // both changed the same single value: this device wins
}

/* ---------- a brand new gym ---------- */
function emptyGymData(name) {
  const d = seed();
  Object.assign(d, {
    members: [],
    payments: [],
    log: [],
    alerts: [],
    leads: [],
    freezeReqs: [],
    notes: [],
    claims: [],
    reminded: {},
    audit: [],
    trainers: [],
    classes: [],
    seq: { id: 100, receipt: 1000, member: 0 },
    demo: { done: {} },
  });
  d.gym = {
    ...d.gym,
    name: name || "My gym",
    area: "",
    phone: "",
    ownerPhone: "",
  };
  delete d.site;
  return d;
}
function normalizeDb(d) {
  d.v = 1;
  d.members = d.members || [];
  d.payments = d.payments || [];
  d.log = d.log || [];
  d.alerts = d.alerts || [];
  d.leads = d.leads || [];
  d.freezeReqs = d.freezeReqs || [];
  d.plans = d.plans || [];
  d.trainers = d.trainers || [];
  d.classes = d.classes || [];
  d.seq = d.seq || { id: 100, receipt: 1000, member: 0 };
  d.demo = d.demo || { done: {} };
  return d;
}

/* ---------- status chip ---------- */
const STATUS_TEXT = {
  saved: "Saved online",
  saving: "Saving...",
  offline: "Offline. Will save when back online",
  conflict: "Updated from another device",
  idle: "",
};
function setStatus(s) {
  cloud.status = s;
  const el = $("#syncchip");
  if (el) {
    el.textContent = STATUS_TEXT[s] || "";
    el.dataset.s = s;
    el.hidden = !STATUS_TEXT[s] || !cloud.gym;
  }
}

/* ================= OWNER ================= */
const cloudAcc = () => {
  const u = (LS.json(SB_SES) || {}).user;
  if (!u || !cloud.gym) return null;
  const md = u.user_metadata || {};
  return {
    name: md.name || (u.email || "").split("@")[0],
    email: u.email,
    gym: md.gym || (db && db.gym.name),
  };
};
const ownerDbReady = () => !!cloud.gym;

async function cloudOwnerOpen(opts = {}) {
  const s = LS.json(SB_SES);
  if (!s) throw Object.assign(new Error("Signed out"), { signedOut: true });
  const md = (s.user && s.user.user_metadata) || {};
  let g = await rpc("owner_load");
  let local = null;
  if (!g) {
    const choice = LS.get(SB_START) || "fresh";
    LS.del(SB_START);
    if (choice === "local") {
      const raw = LS.json("pulse-gym-demo-v1");
      if (raw && raw.v === 1 && !raw.cloudId) local = raw;
    }
    const data = local ? local : emptyGymData(md.gym || "My gym");
    if (local && md.gym) data.gym.name = md.gym;
    g = await rpc("owner_create_gym", {
      p_name: md.gym || data.gym.name,
      p_data: data,
    });
  }
  const server = normalizeDb(g.data);
  let use = server,
    merged = false;
  // unsynced changes from an earlier offline session on this device
  const baseStr = LS.get(SB_BASE),
    cache = LS.json("pulse-gym-demo-v1");
  if (baseStr && cache && cache.cloudId === g.id) {
    try {
      use = normalizeDb(merge3(JSON.parse(baseStr), cache, server));
      merged = !jeq(use, server);
    } catch (e) {
      use = server;
    }
  }
  use.cloudId = g.id;
  cloud.gym = { id: g.id, code: g.code, version: g.version };
  cloud.base = JSON.parse(JSON.stringify(server));
  cloud.sentAuth = {};
  cloud.sentViews = {};
  LS.set(SB_GYM, g.code);
  LS.set(SB_GID, g.id);
  db = use;
  ensureNotes();
  ensurePins();
  ui.gate.sel = (db.members[0] || {}).id || "";
  ui.session = {
    email: (s.user || {}).email || "",
    name: md.name || "",
    exp: 0,
  };
  ui.expired = false;
  if (merged) {
    LS.del(SB_BASE);
    cloud.dirty = true;
  }
  save();
  cloudStartLoops();
  if (merged || cloud.dirty) cloudSoon();
  else cloudSyncSide().catch(() => {});
  setStatus("saved");
  return g;
}
function cloudCloseOwner(keepAccount) {
  clearInterval(cloud.poll);
  clearInterval(cloud.evTimer);
  clearTimeout(cloud.timer);
  cloud.poll = cloud.evTimer = cloud.timer = null;
  cloud.gym = null;
  cloud.dirty = false;
  cloud.base = null;
  cloud.sentAuth = {};
  cloud.sentViews = {};
  ui.session = null;
  if (!keepAccount) {
    LS.del(SB_SES);
    LS.del(SB_GID);
    LS.del(SB_BASE);
    LS.del("pulse-gym-demo-v1");
  }
  db = guestDb();
  setStatus("idle");
}

/* saving */
function cloudSoon() {
  if (!cloud.gym || (db === DBM && DBM)) return;
  cloud.dirty = true;
  setStatus("saving");
  clearTimeout(cloud.timer);
  cloud.timer = setTimeout(cloudFlush, 1200);
}
async function cloudFlush() {
  if (cloud.busy || !cloud.gym) return;
  cloud.busy = true;
  try {
    let guard = 0;
    while (cloud.dirty && guard++ < 5) {
      cloud.dirty = false;
      const snap = JSON.parse(JSON.stringify(db));
      delete snap.cloudId;
      const r = await rpc("owner_save", {
        p_data: snap,
        p_expected: cloud.gym.version,
      });
      if (r.ok) {
        cloud.gym.version = r.version;
        cloud.base = snap;
      } else if (r.conflict) {
        const s = await rpc("owner_load");
        const server = normalizeDb(s.data);
        const mine = JSON.parse(JSON.stringify(db));
        delete mine.cloudId;
        const merged = normalizeDb(merge3(cloud.base || server, mine, server));
        merged.cloudId = cloud.gym.id;
        cloud.gym.version = s.version;
        cloud.base = JSON.parse(JSON.stringify(server));
        db = merged;
        try {
          localStorage.setItem("pulse-gym-demo-v1", JSON.stringify(db));
        } catch (e) {}
        cloud.dirty = true;
        setStatus("conflict");
        cloudRefreshView();
      } else throw new Error(r.error || "save failed");
    }
    LS.del(SB_BASE);
    cloud.offline = false;
    await cloudSyncSide();
    if (!cloud.dirty) setStatus("saved");
    await cloudAckPending();
  } catch (e) {
    if (e.signedOut) {
      cloudSessionEnded();
    } else {
      cloud.dirty = true;
      cloud.offline = true;
      setStatus("offline");
      if (cloud.base && !LS.get(SB_BASE))
        LS.set(SB_BASE, JSON.stringify(cloud.base));
      clearTimeout(cloud.timer);
      cloud.timer = setTimeout(cloudFlush, 15000);
    }
  } finally {
    cloud.busy = false;
  }
}
function cloudSessionEnded() {
  cloudCloseOwner(true);
  ui.expired = true;
  try {
    render();
  } catch (e) {}
  toast("Your session ended. Sign in again.", true);
}
function cloudRefreshView() {
  const t = document.activeElement && document.activeElement.tagName;
  if (
    document.getElementById("mback") ||
    /INPUT|SELECT|TEXTAREA/.test(t || "") ||
    (typeof camStream !== "undefined" && camStream)
  ) {
    chrome();
    return;
  }
  render();
}

/* remote changes and member requests */
function cloudStartLoops() {
  clearInterval(cloud.poll);
  clearInterval(cloud.evTimer);
  cloud.poll = setInterval(cloudPoll, 20000);
  cloud.evTimer = setInterval(cloudPumpEvents, 12000);
  setTimeout(cloudPumpEvents, 1500);
}
async function cloudPoll() {
  if (!cloud.gym || cloud.busy || cloud.dirty) return;
  try {
    const v = await rpc("owner_version");
    if (v && v > cloud.gym.version) {
      const g = await rpc("owner_load");
      if (cloud.dirty || cloud.busy) return;
      const d = normalizeDb(g.data);
      d.cloudId = g.id;
      db = d;
      ensureNotes();
      ensurePins();
      cloud.gym.version = g.version;
      cloud.base = JSON.parse(JSON.stringify(g.data));
      LS.del(SB_BASE);
      try {
        localStorage.setItem("pulse-gym-demo-v1", JSON.stringify(db));
      } catch (e) {}
      cloud.sentAuth = {};
      cloud.sentViews = {};
      cloudRefreshView();
    }
    cloud.offline = false;
    if (cloud.status === "offline") setStatus("saved");
  } catch (e) {
    if (e.signedOut) cloudSessionEnded();
    else if (isNet(e)) setStatus("offline");
  }
}
function applyEvent(e) {
  const m = e.member_id ? memberOf(e.member_id) : null,
    p = e.payload || {};
  if (e.kind === "lead") {
    db.leads.unshift({
      id: "L" + ++db.seq.id,
      t: e.t,
      name: p.name,
      phone: p.phone,
      goal: p.goal || "Membership",
      slot: p.slot || "Morning",
      status: "new",
    });
    addAlert({
      type: "lead",
      title: `New enquiry: ${p.name}`,
      body: `From the website. Interested in: ${p.goal || "membership"}.`,
    });
    return;
  }
  if (!m) return;
  if (e.kind === "pin_set") {
    delete m.pin0;
    m.pinHash = "set";
    m.pinAt = e.t;
    audit("Member set an app PIN", m.name);
  } else if (e.kind === "pin_forgot") {
    if (
      !db.alerts.some((a) => a.type === "pin" && a.memberId === m.id && !a.done)
    )
      addAlert({
        type: "pin",
        key: `pin:${m.id}:${e.id}`,
        memberId: m.id,
        title: `PIN reset asked: ${m.name}`,
        body: "The member forgot the app PIN. Reset it in their profile and send the new PIN on WhatsApp.",
      });
  } else if (e.kind === "freeze") {
    const err = freezeError(m, p.from, +p.days);
    if (err) notify(m.id, "alert", "Freeze request not accepted", err);
    else
      requestFreeze({
        memberId: m.id,
        from: p.from,
        days: +p.days,
        reason: p.reason || "",
      });
  } else if (e.kind === "claim") {
    const err = utrError(p.utr);
    if (err)
      notify(
        m.id,
        "alert",
        "Payment reference not accepted",
        `${p.utr}: ${err} Please check it, or pay at the front desk.`,
      );
    else addClaim({ memberId: m.id, utr: p.utr });
  }
}
async function cloudPumpEvents() {
  if (!cloud.gym || cloud.busy) return;
  try {
    const evs = await rpc("owner_pull_events");
    if (!evs.length) return;
    let n = 0;
    for (const e of evs) {
      if (e.id > (db.evSeen || 0)) {
        applyEvent(e);
        db.evSeen = e.id;
        n++;
      }
    }
    cloud.pendingAck = (cloud.pendingAck || []).concat(evs.map((e) => e.id));
    if (n) {
      commit();
      cloudRefreshView();
      if (db.alerts.some((a) => !a.read && !a.done))
        toast("New request from a member. Open the bell.");
    } else cloudSoon();
  } catch (e) {
    if (e.signedOut) cloudSessionEnded();
  }
}
async function cloudAckPending() {
  if (!cloud.pendingAck || !cloud.pendingAck.length || cloud.dirty) return;
  const ids = cloud.pendingAck;
  cloud.pendingAck = [];
  try {
    await rpc("owner_ack_events", { p_ids: ids });
  } catch (e) {
    cloud.pendingAck = ids.concat(cloud.pendingAck);
  }
}

/* what the server needs to let members in, and what they may see */
function memberSnap(m) {
  const mine = (x) => x.memberId === m.id,
    g = { ...db.gym };
  delete g.ownerPhone;
  if (g.pay) g.pay = { ...g.pay, img: undefined };
  const { pin0, pinHash, pinSalt, pinAt, pinEpoch, ...mem } = m;
  return {
    v: 1,
    gym: { ...g, code: cloud.gym.code },
    plans: db.plans,
    member: mem,
    payments: db.payments.filter(mine).slice(-30),
    log: db.log
      .filter((x) => mine(x) && (x.kind === "in" || x.kind === "out"))
      .slice(-120),
    notes: noteList().filter(mine).slice(0, 40),
    freezeReqs: db.freezeReqs.filter(mine).slice(0, 10),
    claims: (db.claims || []).filter(mine).slice(0, 10),
  };
}
async function cloudSyncSide() {
  if (!cloud.gym) return;
  const auth = [];
  for (const m of db.members) {
    const k = `${m.phone}|${m.pin0 || ""}|${m.pinEpoch || 0}`;
    if (cloud.sentAuth[m.id] !== k)
      auth.push({
        id: m.id,
        phone: m.phone,
        pin0: m.pin0 || null,
        epoch: m.pinEpoch || 0,
        k,
      });
  }
  for (let i = 0; i < auth.length; i += 100) {
    const part = auth.slice(i, i + 100);
    await rpc("owner_sync_members", { p_items: part.map(({ k, ...x }) => x) });
    part.forEach((x) => {
      cloud.sentAuth[x.id] = x.k;
    });
  }
  const views = [];
  for (const m of db.members) {
    const snap = memberSnap(m),
      k = JSON.stringify(snap);
    if (cloud.sentViews[m.id] !== k) views.push({ id: m.id, snap, k });
  }
  for (let i = 0; i < views.length; i += 25) {
    const part = views.slice(i, i + 25);
    await rpc("owner_push_views", { p_items: part.map(({ k, ...x }) => x) });
    part.forEach((x) => {
      cloud.sentViews[x.id] = x.k;
    });
  }
}

/* ---------- owner sign up, sign in, password ---------- */
async function cloudSignedIn(sessionJson) {
  sbStore(sessionJson);
  LS.set(SB_SEEN, "1");
  cloud.loading = true;
  try {
    await cloudOwnerOpen();
    ui.authTab = "in";
  } finally {
    cloud.loading = false;
  }
}
const cloudSignup = async (f, d) => {
  const err = (t) => {
    $("#aerr").textContent = t;
  };
  const name = (d.name || "").trim(),
    gym = (d.gym || "").trim(),
    email = (d.email || "").trim().toLowerCase();
  if (name.length < 2) return err("Enter your name.");
  if (gym.length < 2) return err("Enter the gym name.");
  if (!emailOk(email)) return err("Enter a valid email address.");
  const pe = pwError(d.pw || "");
  if (pe) return err(pe);
  if (d.pw !== d.pw2) return err("The two passwords do not match.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  btn.textContent = "Creating account...";
  try {
    LS.set(SB_START, d.start === "local" ? "local" : "fresh");
    const j = await sbHttp("/auth/v1/signup", {
      method: "POST",
      body: { email, password: d.pw, data: { name, gym } },
    });
    if (j && j.access_token) {
      await cloudSignedIn(j);
      audit("Owner account created", email);
      save();
      render();
      toast("Welcome, " + first(name));
      return;
    }
    if (
      (j &&
        j.user &&
        Array.isArray(j.user.identities) &&
        !j.user.identities.length) ||
      (j && Array.isArray(j.identities) && !j.identities.length)
    ) {
      btn.disabled = false;
      btn.textContent = "Create account";
      return err("An account with this email already exists. Sign in instead.");
    }
    ui.authTab = "confirm";
    ui.confirmEmail = email;
    render();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Create account";
    err(
      isNet(e)
        ? "No internet connection. Try again when you are online."
        : /already|registered/i.test(e.message)
          ? "An account with this email already exists. Sign in instead."
          : /rate|too many|seconds/i.test(e.message)
            ? "Too many sign-up emails were sent. Wait a few minutes and try again."
            : e.message || "Could not create the account.",
    );
  }
};
const cloudSignin = async (f, d) => {
  const err = (t) => {
      $("#aerr").textContent = t;
    },
    email = (d.email || "").trim().toLowerCase();
  if (!emailOk(email) || !d.pw) return err("Enter your email and password.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  btn.textContent = "Signing in...";
  try {
    const j = await sbHttp("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: { email, password: d.pw },
    });
    await cloudSignedIn(j);
    audit("Signed in", email);
    save();
    render();
    toast("Welcome back, " + first(cloudAcc() ? cloudAcc().name : "owner"));
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Sign in";
    err(
      isNet(e)
        ? "No internet connection. Try again when you are online."
        : /confirm/i.test(e.message)
          ? "Confirm your email first. Open the link we sent you, then sign in."
          : e.status === 400 || e.status === 401
            ? "Email or password is incorrect."
            : e.message || "Could not sign in.",
    );
  }
};
const cloudRecover = async (f, d) => {
  const err = (t) => {
      $("#aerr").textContent = t;
    },
    email = (d.email || "").trim().toLowerCase();
  if (!emailOk(email)) return err("Enter the email you signed up with.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const back = encodeURIComponent(location.origin + location.pathname);
    await sbHttp("/auth/v1/recover?redirect_to=" + back, {
      method: "POST",
      body: { email },
    });
    ui.authTab = "sent";
    ui.confirmEmail = email;
    render();
  } catch (e) {
    btn.disabled = false;
    err(
      isNet(e)
        ? "No internet connection."
        : /rate|seconds|too many/i.test(e.message)
          ? "An email was sent a moment ago. Wait a minute and try again."
          : e.message || "Could not send the email.",
    );
  }
};
const cloudNewpw = async (f, d) => {
  const err = (t) => {
    $("#aerr").textContent = t;
  };
  const pe = pwError(d.pw || "");
  if (pe) return err(pe);
  if (d.pw !== d.pw2) return err("The two passwords do not match.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const token = await sbToken();
    if (!token) {
      btn.disabled = false;
      return err("This reset link has expired. Ask for a new one.");
    }
    await sbHttp("/auth/v1/user", {
      method: "PUT",
      body: { password: d.pw },
      token,
    });
    cloud.loading = true;
    try {
      await cloudOwnerOpen();
    } finally {
      cloud.loading = false;
    }
    ui.authTab = "in";
    render();
    toast("Password changed. You are signed in.");
  } catch (e) {
    btn.disabled = false;
    err(
      isNet(e)
        ? "No internet connection."
        : /same|different/i.test(e.message)
          ? "Choose a password you have not used before."
          : e.message || "Could not change the password.",
    );
  }
};
const cloudChpw = async (f, d) => {
  const err = (t) => {
      $("#cerr").textContent = t;
    },
    a = cloudAcc();
  if (!d.cur) return err("Enter your current password.");
  const pe = pwError(d.pw || "");
  if (pe) return err(pe);
  if (d.pw !== d.pw2) return err("The two new passwords do not match.");
  if (d.pw === d.cur)
    return err("Choose a password that is different from the current one.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    await sbHttp("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: { email: a.email, password: d.cur },
    });
  } catch (e) {
    btn.disabled = false;
    return err(
      isNet(e)
        ? "No internet connection."
        : "The current password is not correct.",
    );
  }
  try {
    await sbHttp("/auth/v1/user", {
      method: "PUT",
      body: { password: d.pw },
      token: await sbToken(),
    });
    audit("Password changed");
    save();
    render();
    toast("Password changed");
  } catch (e) {
    btn.disabled = false;
    err(e.message || "Could not change the password.");
  }
};
const cloudSignout = async () => {
  audit("Signed out", ui.session ? ui.session.email : "");
  save();
  try {
    await cloudFlush();
  } catch (e) {}
  const t = LS.json(SB_SES);
  if (t) {
    try {
      await sbHttp("/auth/v1/logout", {
        method: "POST",
        token: t.access_token,
      });
    } catch (e) {}
  }
  cloudCloseOwner(false);
  go("start");
  toast("Signed out");
};

function cloudAuthView() {
  const tab = ui.authTab || (LS.get(SB_SEEN) ? "in" : "up");
  if (
    cloud.loading ||
    (LS.json(SB_SES) && !cloud.gym && !ui.expired && cloud.opening)
  )
    return `<div class="authcard card"><h2>Opening your gym...</h2><p class="mute" style="margin-top:8px">Loading the latest data.</p></div>`;
  const pw = (id, name, label, auto) =>
    `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${name}" type="password" autocomplete="${auto}"></div>`;
  const lock =
    '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
  const titles = {
    up: "Create your gym account",
    in: "Owner sign in",
    forgot: "Reset password",
    newpw: "Choose a new password",
    confirm: "Check your email",
    sent: "Check your email",
  };
  const head = `<div class="row" style="margin-bottom:14px"><span class="tile-ic">${lock}</span><div><h2>${titles[tab] || "Owner sign in"}</h2><div class="mute sm">Only the owner can open the Owner app</div></div></div>`;
  const hasLocal = !!LS.get("pulse-gym-demo-v1");
  let body;
  if (tab === "up")
    body = `<form data-form="signup" novalidate>
      <div class="field"><label for="sname">Your name</label><input id="sname" name="name" autocomplete="name"></div>
      <div class="field"><label for="sgym">Gym name</label><input id="sgym" name="gym" autocomplete="organization" value="VX9 Fitness Club"></div>
      <div class="field"><label for="semail">Email</label><input id="semail" name="email" type="email" autocomplete="email" inputmode="email"></div>
      ${pw("spw", "pw", "Password", "new-password")}${pw("spw2", "pw2", "Confirm password", "new-password")}
      <p class="xs mute" style="margin:-4px 0 12px">At least 8 characters with a letter and a number.</p>
      ${hasLocal ? `<div class="field"><label>Start with</label><label class="row" style="align-items:center;margin-bottom:6px"><input type="radio" name="start" value="fresh" checked style="width:20px;height:20px;margin-top:2px"><span class="sm">An empty gym</span></label><label class="row" style="align-items:flex-start"><input type="radio" name="start" value="local" style="width:20px;height:20px;margin-top:2px"><span class="sm">The data already on this device</span></label></div>` : ""}
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Create account</button>
      <p style="margin-top:12px;text-align:center"><button type="button" class="linkbtn" data-act="auth-tab" data-t="in">I already have an account</button></p></form>`;
  else if (tab === "in")
    body = `<form data-form="signin" novalidate>
      <div class="field"><label for="iemail">Email</label><input id="iemail" name="email" type="email" autocomplete="username" inputmode="email"></div>
      ${pw("ipw", "pw", "Password", "current-password")}
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Sign in</button>
      <div class="row between wrap" style="margin-top:12px"><button type="button" class="linkbtn" data-act="auth-tab" data-t="forgot">Forgot password?</button><button type="button" class="linkbtn" data-act="auth-tab" data-t="up">Create a gym account</button></div></form>`;
  else if (tab === "forgot")
    body = `<form data-form="recover" novalidate>
      <p class="sm mute" style="margin-bottom:12px">Enter your email. We send a link to choose a new password.</p>
      <div class="field"><label for="remail">Email</label><input id="remail" name="email" type="email" autocomplete="email" inputmode="email"></div>
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Send reset link</button>
      <p style="margin-top:12px;text-align:center"><button type="button" class="linkbtn" data-act="auth-tab" data-t="in">Back to sign in</button></p></form>`;
  else if (tab === "newpw")
    body = `<form data-form="newpw" novalidate>
      ${pw("npw", "pw", "New password", "new-password")}${pw("npw2", "pw2", "Confirm new password", "new-password")}
      <div class="field err" id="aerr" role="alert"></div><button class="btn primary block" type="submit">Save password and sign in</button></form>`;
  else
    body = `<div class="note"><b>${tab === "sent" ? "Reset link sent" : "Confirm your email"}</b><p class="sm" style="margin-top:6px">${tab === "sent" ? "If" : "We sent a link to"} <b>${esc(ui.confirmEmail || "your email")}</b>${tab === "sent" ? " has an account, a reset link is on its way." : "."} Open it on this phone${tab === "sent" ? "" : ", then come back and sign in"}. Check the spam folder if it does not arrive.</p></div>
      <p style="margin-top:12px;text-align:center"><button type="button" class="linkbtn" data-act="auth-tab" data-t="in">Back to sign in</button></p>`;
  const exp =
    ui.expired && tab === "in"
      ? '<div class="note" role="status" style="margin-bottom:12px">Your session ended. Sign in again to continue.</div>'
      : "";
  return `<div class="authcard card">${head}${exp}${body}<p class="note" style="margin-top:14px"><b>Your data is saved online.</b> Sign in on any phone with the same email and password. Each gym only ever sees its own data.</p></div>`;
}

/* hash from an email link: sign-up confirmation or password reset */
function cloudConsumeHash() {
  const h = location.hash.replace(/^#/, "");
  if (!/access_token=/.test(h)) return null;
  const p = new URLSearchParams(h);
  const type = p.get("type");
  const s = sbStore({
    access_token: p.get("access_token"),
    refresh_token: p.get("refresh_token"),
    expires_in: +p.get("expires_in") || 3600,
    expires_at: +p.get("expires_at") || 0,
  });
  try {
    history.replaceState(
      null,
      "",
      location.pathname + location.search + "#owner",
    );
  } catch (e) {}
  return { type, s };
}

/* ================= GUEST (public website) ================= */
function guestDb() {
  const d = emptyGymData("Gym");
  d.guest = true;
  return d;
}
async function cloudGuestLoad(code) {
  if (!code) return;
  try {
    const p = await rpc("gym_public", { p_gym: code }, true);
    if (p && p.site && !cloud.gym) {
      const s = p.site;
      cloud.guest = { code, name: p.name };
      Object.assign(db, {
        gym: { ...db.gym, ...s.gym },
        plans: s.plans || [],
        trainers: s.trainers || [],
        classes: s.classes || [],
      });
      if (s.site) db.site = s.site;
      else delete db.site;
      render();
    }
  } catch (e) {}
}
const gymCodeHere = () => (cloud.gym && cloud.gym.code) || LS.get(SB_GYM) || "";
const cloudTrial = async (f, d) => {
  const t = (x) => {
    $("#terr").textContent = x;
  };
  const name = (d.name || "").trim();
  if (name.length < 2) return t("Please enter your name.");
  if (!/^\d{10}$/.test(d.phone || ""))
    return t("Enter a 10 digit mobile number.");
  const email = (d.email || "").trim();
  if (email && !emailOk(email))
    return t("That email address does not look right.");
  if (!interestOptions().includes(d.goal))
    return t("Choose what you are interested in.");
  if (cloud.gym) {
    ui.trialDone = addLead({
      name,
      phone: d.phone,
      email,
      goal: d.goal,
      slot: d.slot,
    });
    render();
    const x = $("#trial");
    if (x) x.scrollIntoView({ behavior: "smooth" });
    return;
  }
  const code = gymCodeHere();
  if (!code)
    return t(
      "This page needs the gym link to send an enquiry. Ask the gym for its link.",
    );
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "lead_submit",
      {
        p_gym: code,
        p_name: name,
        p_phone: d.phone,
        p_goal: d.goal,
        p_slot: d.slot,
      },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      return t(
        r.error === "busy"
          ? "Too many enquiries right now. Please try again later."
          : "Could not send. Please check the details.",
      );
    }
    ui.trialDone = { name, goal: d.goal, slot: d.slot, sent: true };
    render();
    const x = $("#trial");
    if (x) x.scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    btn.disabled = false;
    t(
      isNet(e)
        ? "No internet connection. Try again when you are online."
        : "Could not send. Please try again.",
    );
  }
};

/* ================= MEMBER ================= */
const memSession = () => LS.json(SB_MEM);
const memReadSet = () => new Set(LS.json(SB_READ) || []);
function snapToDb(s, prev) {
  const reads = memReadSet();
  const d = {
    v: 1,
    gym: s.gym,
    plans: s.plans || [],
    members: [s.member],
    payments: s.payments || [],
    log: s.log || [],
    alerts: [],
    leads: [],
    trainers: [],
    classes: [],
    freezeReqs: (s.freezeReqs || []).slice(),
    claims: (s.claims || []).slice(),
    notes: (s.notes || []).map((n) =>
      reads.has(n.id) ? { ...n, read: true } : n,
    ),
    reminded: {},
    audit: [],
    seq: { id: 1e7, receipt: 0, member: 0 },
    demo: { done: {} },
    mem: true,
  };
  // show a just-sent request right away, until the owner app has picked it up
  const tf = ui.tmpFz;
  if (tf) {
    if (
      d.freezeReqs.some((r) => r.status === "pending") ||
      Date.now() - tf.t > 180000
    )
      ui.tmpFz = null;
    else d.freezeReqs.unshift(tf.r);
  }
  const tc = ui.tmpClaim;
  if (tc) {
    if (
      d.claims.some((c) => c.status === "pending" && c.utr === tc.c.utr) ||
      Date.now() - tc.t > 180000
    )
      ui.tmpClaim = null;
    else d.claims.unshift(tc.c);
  }
  return d;
}
async function memPull(first) {
  const ses = memSession();
  if (!ses) return false;
  try {
    const r = await rpc("member_pull", { p_token: ses.token }, true);
    if (!r.ok) {
      memEnd();
      return false;
    }
    cloud.mem = { ...ses, must: r.must_change, at: r.at };
    if (r.must_change) {
      ui.setPin = ses.id;
    }
    if (r.snap) {
      const changed =
        first || cloud.mem.lastAt !== r.at || ui.tmpFz || ui.tmpClaim;
      if (changed) {
        cloud.mem.lastAt = r.at;
        DBM = snapToDb(r.snap);
        db = DBM;
        ui.portal = ses.id;
        if (!first) {
          try {
            memRefreshView();
          } catch (e) {}
        }
      }
    }
    return true;
  } catch (e) {
    return isNet(e) ? !!DBM : false;
  }
}
function memRefreshView() {
  const t = document.activeElement && document.activeElement.tagName;
  if (ui.route !== "portal") return;
  if (
    document.getElementById("mback") ||
    /INPUT|SELECT|TEXTAREA/.test(t || "")
  ) {
    tickPortal();
    return;
  }
  render();
}
function memEnd() {
  LS.del(SB_MEM);
  cloud.mem = null;
  DBM = null;
  ui.portal = null;
  ui.setPin = null;
  if (!cloud.gym) db = guestDb();
}
let memTimer = null;
function memStartLoop() {
  clearInterval(memTimer);
  memTimer = setInterval(() => {
    if (cloud.mem && document.visibilityState !== "hidden")
      memPull(false).then((ok) => {
        if (!ok && !cloud.mem) {
          render();
          toast("You were signed out. Log in again.");
        }
      });
  }, 8000);
}

function cloudPortalLogin() {
  if (cloud.mem && !DBM && !ui.setPin)
    return `<div class="phone"><div class="card"><h2>Almost there</h2><p class="mute" style="margin:8px 0 14px">The gym is still getting your profile ready. This page checks again every few seconds.</p><button class="btn block" data-act="pin-refresh">Check now</button><p style="margin-top:12px;text-align:center"><button class="linkbtn" data-act="portal-out">Log out</button></p></div></div>`;
  if (ui.setPin && cloud.mem) return cloudPortalSetPin();
  if (ui.forgot) return cloudPortalForgot();
  const code = gymCodeHere();
  const gname = cloud.guest && cloud.guest.name ? cloud.guest.name : "";
  return `<div class="phone">
    <div class="card"><h2>Member app</h2><p class="mute" style="margin:6px 0 14px">${gname ? esc(gname) + ". " : ""}Your gate pass, attendance, fee date and freeze requests in one place.</p>
      <form data-form="plogin" novalidate>
        ${code ? `<input type="hidden" name="gym" value="${esc(code)}">` : `<div class="field"><label for="lgym">Gym code</label><input id="lgym" name="gym" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="6 letters, from your gym"></div>`}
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
      <p class="xs mute" style="margin-top:8px">No SMS or OTP is used, so there is nothing to wait for.</p></section></div>`;
}
function cloudPortalSetPin() {
  return `<div class="phone"><div class="card"><h2>Choose your own PIN</h2><p class="mute" style="margin:6px 0 14px">The temporary PIN was only for the first login. Pick a PIN only you know.</p>
    <form data-form="psetpin" novalidate>
      <div class="field"><label for="spin">New PIN</label><input id="spin" name="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" placeholder="4 to 6 digits"></div>
      <div class="field"><label for="spin2">Confirm PIN</label><input id="spin2" name="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
      <div class="field err" id="perr" role="alert"></div>
      <button class="btn primary block" type="submit">Save PIN and continue</button>
      <p style="margin-top:10px;text-align:center"><button class="linkbtn" type="button" data-act="portal-out">Cancel</button></p></form></div></div>`;
}
function cloudPortalForgot() {
  const gp = String((cloud.guest && cloud.guest.phone) || "")
      .replace(/\D/g, "")
      .slice(-10),
    ph = ui.forgotDone;
  const wa =
    gp.length === 10
      ? `<a class="btn block" target="_blank" rel="noopener" href="${waLink(gp, `Hi, I forgot my PIN for the gym member app.${ph ? " My mobile number is " + ph + "." : ""} Please send me a new temporary PIN.`)}">Ask the front desk on WhatsApp</a>`
      : "";
  return `<div class="phone"><div class="card"><h2>Forgot your PIN?</h2>
    ${
      ph
        ? `<div class="note" style="margin:12px 0">If ${esc(ph)} is a member number, the front desk has been told. They will send you a new temporary PIN on WhatsApp. For a faster reply, message them yourself.</div>${wa}`
        : `<p class="mute" style="margin:6px 0 14px">The gym resets your PIN and sends you a new temporary PIN. You then choose your own again.</p>
      <form data-form="pforgot" novalidate>
        <div class="field"><label for="fphone">Mobile number</label><input id="fphone" name="phone" inputmode="numeric" maxlength="10" placeholder="Number you gave the gym"></div>
        <div class="field err" id="ferr" role="alert"></div>
        <button class="btn primary block" type="submit">Tell the front desk</button></form>
        <div style="margin-top:10px">${wa}</div>`
    }
    <p style="margin-top:12px;text-align:center"><button class="linkbtn" type="button" data-act="pin-back">Back to login</button></p></div></div>`;
}
const pinMsg = (r, wait) =>
  ({
    trivial:
      "That PIN is too easy to guess. Avoid 1234, 0000 or repeated digits.",
    format: "Use 4 to 6 digits for the PIN.",
    same: "Choose a PIN different from the temporary one.",
    old: "Your current PIN is not correct.",
    locked: `Too many tries. Wait ${Math.ceil((wait || 60) / 60)} minute${(wait || 60) > 90 ? "s" : ""}.`,
    session: "Your login ended. Log in again.",
  })[r] || "Something went wrong. Please try again.";
async function cloudPlogin(f, d) {
  const err = (t) => {
      $("#lerr").textContent = t;
    },
    ph = (d.phone || "").trim(),
    pin = (d.pin || "").trim(),
    gym = String(d.gym || "")
      .trim()
      .toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(gym))
    return err("Enter the 6 letter gym code from your gym.");
  if (!/^\d{10}$/.test(ph)) return err("Enter your 10 digit mobile number.");
  if (!/^\d{4,6}$/.test(pin)) return err("Enter your PIN (4 to 6 digits).");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "member_login",
      { p_gym: gym, p_phone: ph, p_pin: pin },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      return err(
        r.error === "locked"
          ? pinMsg("locked", r.wait)
          : "Gym code, mobile number or PIN is incorrect. Forgot your PIN? Use the link below.",
      );
    }
    LS.set(SB_GYM, gym);
    LS.set(SB_MEM, JSON.stringify({ gym, token: r.token, id: r.member_id }));
    await memPull(true);
    memStartLoop();
    if (r.must_change) ui.setPin = r.member_id;
    render();
  } catch (e) {
    btn.disabled = false;
    err(
      isNet(e)
        ? "No internet connection. Try again when you are online."
        : "Could not log in. Please try again.",
    );
  }
}
async function cloudSetPin(f, d) {
  const err = (t) => {
      $("#perr").textContent = t;
    },
    ses = memSession();
  if (!ses) return render();
  if (!/^\d{4,6}$/.test(d.pin || ""))
    return err("Use 4 to 6 digits for the PIN.");
  if (d.pin !== d.pin2) return err("The two PINs do not match.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "member_set_pin",
      { p_token: ses.token, p_pin: d.pin },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      if (r.error === "session") {
        memEnd();
        return render();
      }
      return err(pinMsg(r.error));
    }
    ui.setPin = null;
    cloud.mem.must = false;
    await memPull(true);
    render();
    toast("Your PIN is set. Use it next time you log in.");
  } catch (e) {
    btn.disabled = false;
    err(isNet(e) ? "No internet connection." : "Could not save the PIN.");
  }
}
async function cloudChangePin(f, d) {
  const err = (t) => {
      $("#cerr").textContent = t;
    },
    ses = memSession();
  if (!ses) return;
  if (!/^\d{4,6}$/.test(d.pin || ""))
    return err("Use 4 to 6 digits for the new PIN.");
  if (d.pin !== d.pin2) return err("The two PINs do not match.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "member_change_pin",
      { p_token: ses.token, p_old: d.old || "", p_new: d.pin },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      return err(pinMsg(r.error, r.wait));
    }
    closeModal();
    toast("PIN changed");
  } catch (e) {
    btn.disabled = false;
    err(isNet(e) ? "No internet connection." : "Could not change the PIN.");
  }
}
async function cloudForgot(f, d) {
  const ph = (d.phone || "").trim();
  if (!/^\d{10}$/.test(ph))
    return void ($("#ferr").textContent = "Enter your 10 digit mobile number.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    await rpc("member_forgot_pin", { p_gym: gymCodeHere(), p_phone: ph }, true);
    ui.forgotDone = ph;
    render();
  } catch (e) {
    btn.disabled = false;
    $("#ferr").textContent = isNet(e)
      ? "No internet connection. Use the WhatsApp button instead."
      : "Could not send. Use the WhatsApp button instead.";
  }
}
async function cloudFreeze(f, d) {
  const m = memberOf(f.dataset.id),
    err = freezeError(m, d.from, +d.days),
    ses = memSession();
  if (err) return void ($("#fzerr").textContent = err);
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "member_freeze_request",
      {
        p_token: ses.token,
        p_from: d.from,
        p_days: +d.days,
        p_reason: (d.reason || "").trim().slice(0, 120),
      },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      return void ($("#fzerr").textContent =
        r.error === "pending"
          ? "You already have a freeze request waiting for approval."
          : r.error === "session"
            ? pinMsg("session")
            : "Please check the dates and try again.");
    }
    ui.tmpFz = {
      t: Date.now(),
      r: {
        id: "tmp",
        memberId: m.id,
        t: Date.now(),
        from: d.from,
        days: +d.days,
        reason: (d.reason || "").trim().slice(0, 120) || "No reason given",
        status: "pending",
      },
    };
    DBM.freezeReqs.unshift(ui.tmpFz.r);
    render();
    toast("Freeze request sent to the front desk");
  } catch (e) {
    btn.disabled = false;
    $("#fzerr").textContent = isNet(e)
      ? "No internet connection. Try again when you are online."
      : "Could not send. Please try again.";
  }
}
async function cloudClaim(f, d) {
  const m = memberOf(f.dataset.id),
    utr = (d.utr || "").replace(/\s/g, ""),
    ses = memSession(),
    e0 = (x) => {
      $("#claimerr").textContent = x;
    };
  if (!/^\d{12}$/.test(utr)) return e0("The UPI reference is 12 digits.");
  const btn = $("button[type=submit]", f);
  btn.disabled = true;
  try {
    const r = await rpc(
      "member_claim",
      { p_token: ses.token, p_utr: utr },
      true,
    );
    if (!r.ok) {
      btn.disabled = false;
      return e0(
        r.error === "used"
          ? "This reference was already used for another payment."
          : r.error === "session"
            ? pinMsg("session")
            : "The UPI reference is 12 digits.",
      );
    }
    const plan = planOf(m.planId);
    ui.tmpClaim = {
      t: Date.now(),
      c: {
        id: "tmp",
        memberId: m.id,
        t: Date.now(),
        utr,
        amount: plan.price,
        planId: m.planId,
        status: "pending",
      },
    };
    DBM.claims.unshift(ui.tmpClaim.c);
    render();
    toast("Sent to the front desk. You will be told when it is confirmed.");
  } catch (e) {
    btn.disabled = false;
    e0(
      isNet(e)
        ? "No internet connection. Try again when you are online."
        : "Could not send. Please try again.",
    );
  }
}

/* ================= wiring ================= */
function installCloud() {
  authView = cloudAuthView;
  portalLogin = cloudPortalLogin;
  FORMS.signup = cloudSignup;
  FORMS.signin = cloudSignin;
  FORMS.recover = cloudRecover;
  FORMS.newpw = cloudNewpw;
  FORMS.chpw = cloudChpw;
  ACT.signout = cloudSignout;
  FORMS.trial = cloudTrial;
  FORMS.plogin = cloudPlogin;
  FORMS.psetpin = cloudSetPin;
  FORMS.pchange = cloudChangePin;
  FORMS.pforgot = cloudForgot;
  FORMS.freeze = cloudFreeze;
  FORMS.claim = cloudClaim;
  ACT["portal-out"] = async () => {
    const ses = memSession();
    if (ses) {
      try {
        await rpc("member_logout", { p_token: ses.token }, true);
      } catch (e) {}
    }
    clearInterval(memTimer);
    memEnd();
    ui.forgot = false;
    ui.forgotDone = null;
    render();
  };
  ACT["portal-pick"] = () => {};
  const readOld = ACT["notes-read"];
  ACT["notes-read"] = (el) => {
    if (!DBM) return readOld(el);
    const set = memReadSet();
    notesFor(el.dataset.id).forEach((n) => {
      n.read = true;
      set.add(n.id);
    });
    LS.set(SB_READ, JSON.stringify([...set].slice(-300)));
    const c = $("#notescard");
    if (c) c.innerHTML = notesInner(memberOf(el.dataset.id));
  };
  ACT["pin-refresh"] = async () => {
    await memPull(false);
    render();
  };
  ACT["pin-back"] = () => {
    ui.forgot = false;
    ui.forgotDone = null;
    render();
  };
  // PIN reset for a member, owner side: the server learns the new temporary PIN on the next sync
  const resetOld = ACT["pin-reset"];
  ACT["pin-reset"] = (el) => {
    resetOld(el);
    cloudSoon();
  };
  const baseChrome = chrome;
  chrome = function () {
    baseChrome();
    const gb = $("#guidebtn");
    if (gb) gb.hidden = true;
    const gn = $("#gymname");
    if (gn)
      gn.textContent = cloud.gym
        ? db.gym.name
        : cloud.mem && DBM
          ? DBM.gym.name
          : (cloud.guest && cloud.guest.name) || "Gym app";
    setStatus(cloud.status);
  };
  // the demo reset buttons would overwrite real data: switch them off online
  for (const k of [
    "reset",
    "reset-yes",
    "erase-ask",
    "erase-yes",
    "guide",
    "guide-go",
  ])
    ACT[k] = () => toast("This is not available in online mode.", true);
  // header chip and gym name
  const bar = document.querySelector(".demobar-in");
  if (bar) {
    const keep = bar.querySelector("#installbtn");
    bar.innerHTML =
      '<b>Online</b><span id="syncchip" hidden></span><button class="linkbtn" id="switchapp" data-act="go" data-to="start" hidden>Switch app</button>';
    if (keep) bar.insertBefore(keep, bar.querySelector("#switchapp"));
  }
  // switching between the owner's data and a member's small copy
  const baseRender = render;
  render = function () {
    const wantMem = APPOF[ui.route] === "member" && DBM;
    if (db !== DBM) DBO = db;
    db = wantMem ? DBM : DBO || db;
    return baseRender();
  };
}
let DBO = null;
async function cloudBoot() {
  const q = new URLSearchParams(location.search),
    g = (q.get("g") || "").toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(g)) LS.set(SB_GYM, g);
  db = guestDb();
  DBO = db;
  const hashAuth = cloudConsumeHash();
  if (hashAuth && hashAuth.type === "recovery") {
    ui.authTab = "newpw";
    ui.route = "owner";
  }
  // member session on this phone?
  const ses = memSession();
  if (ses) {
    ui.route =
      location.hash.slice(1) && ROUTES[location.hash.slice(1)]
        ? ui.route
        : "portal";
    await memPull(true);
    memStartLoop();
  }
  // owner session?
  if (LS.json(SB_SES) && !(hashAuth && hashAuth.type === "recovery")) {
    cloud.opening = true;
    try {
      await cloudOwnerOpen();
    } catch (e) {
      if (e.signedOut || (e.status >= 400 && e.status < 500)) {
        LS.del(SB_SES);
        ui.expired = !!e.signedOut;
      } else if (isNet(e)) {
        // offline: use the copy saved on this device
        const cache = LS.json("pulse-gym-demo-v1");
        if (cache && cache.cloudId && cache.cloudId === LS.get(SB_GID)) {
          const s = LS.json(SB_SES),
            md = (s.user && s.user.user_metadata) || {};
          db = normalizeDb(cache);
          DBO = db;
          cloud.gym = { id: cache.cloudId, code: LS.get(SB_GYM), version: -1 };
          cloud.offline = true;
          cloud.dirty = true;
          ui.session = {
            email: (s.user || {}).email || "",
            name: md.name || "",
            exp: 0,
          };
          ui.gate.sel = (db.members[0] || {}).id || "";
          cloud.versionUnknown = true;
          cloudStartLoops();
          setStatus("offline");
        }
      }
    }
    cloud.opening = false;
  } else if (hashAuth && hashAuth.s && hashAuth.type !== "recovery") {
    // e-mail confirmation link
    try {
      await cloudSignedIn(hashAuth.s);
      ui.route = "owner";
    } catch (e) {}
  }
  if (!cloud.gym && !DBM) {
    const code = LS.get(SB_GYM);
    if (code) cloudGuestLoad(code);
  } else if (!cloud.gym && DBM) {
    cloud.guest = {
      code: LS.get(SB_GYM),
      name: DBM.gym.name,
      phone: DBM.gym.phone,
    };
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && cloud.gym && cloud.dirty)
      cloudFlush();
    if (document.visibilityState === "visible") {
      if (cloud.gym) {
        cloudPoll();
        cloudPumpEvents();
      }
      if (cloud.mem) memPull(false);
    }
  });
  window.addEventListener("online", () => {
    if (cloud.gym && cloud.dirty) cloudFlush();
  });
}
