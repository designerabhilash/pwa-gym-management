'use strict';
/* Owner sign up and sign in. Only the owner can open the Owner app.
   Demo limit: the account lives in this browser, so it locks the screen but cannot protect the data.
   A live gym needs sign-in checked by a server. */
const ACC_KEY = 'pulse-gym-owner-v1', SES_KEY = 'pulse-gym-session';
let ACC;
const acc = () => { if (CLOUD) return typeof cloudAcc === 'function' ? cloudAcc() : null; if (ACC === undefined) { try { ACC = JSON.parse(localStorage.getItem(ACC_KEY) || 'null'); } catch (e) { ACC = null; } } return ACC; };
const saveAcc = a => { ACC = a; try { a ? localStorage.setItem(ACC_KEY, JSON.stringify(a)) : localStorage.removeItem(ACC_KEY); } catch (e) { /* kept in memory only */ } };
const KEEP_KEY = 'pulse-gym-keep-v1', KEEP_DAYS = 30, KEEP_MS = KEEP_DAYS * 864e5;
/* A session lasts until the owner signs out. With "Keep me signed in" (the default) it survives closing the app and
   is renewed on every visit, so it only ends after 30 days unused. Without it, it ends when the tab closes. */
function signedIn() {
  const s = ui.session;
  if (s && s.exp && Date.now() > s.exp) { endSession(); ui.expired = true; return false; }
  return !!s;
}
function startSession(a, keep = true) {
  ui.session = { email: a.email, name: a.name, exp: keep ? Date.now() + KEEP_MS : 0 }; ui.expired = false;
  try { sessionStorage.setItem(SES_KEY, a.email); } catch (e) { }
  try { keep ? localStorage.setItem(KEEP_KEY, JSON.stringify({ email: a.email, exp: ui.session.exp })) : localStorage.removeItem(KEEP_KEY); } catch (e) { }
}
function restoreSession() {
  const a = acc(); if (!a) return;
  try { if (sessionStorage.getItem(SES_KEY) === a.email) { ui.session = { email: a.email, name: a.name, exp: 0 }; } } catch (err) { }
  try {
    const k = JSON.parse(localStorage.getItem(KEEP_KEY) || 'null');
    if (k && k.email === a.email) {
      if (Date.now() > k.exp) { localStorage.removeItem(KEEP_KEY); if (!ui.session) ui.expired = true; }
      else { startSession(a, true); }   // renew for another 30 days
    }
  } catch (err) { }
}
function endSession() { ui.session = null; try { sessionStorage.removeItem(SES_KEY); localStorage.removeItem(KEEP_KEY); } catch (e) { } }
const b64e = u => btoa(String.fromCharCode(...u));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function derive(secret, saltB64) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  return b64e(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64d(saltB64), iterations: 150000, hash: 'SHA-256' }, key, 256)));
}
const normRec = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function newRecovery() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return Array.from(rnd(16), b => A[b % A.length]).join('').replace(/(.{4})(?=.)/g, '$1-'); }
const pwError = p => p.length < 8 ? 'Use at least 8 characters for the password.' : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'The password needs a letter and a number.' : '';
const cryptoOk = () => !!(window.crypto && crypto.subtle);

function authView() {
  const a = acc(), tab = !a ? 'up' : (ui.authTab === 'forgot' ? 'forgot' : 'in');
  const pw = (id, name, label, auto) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${name}" type="password" autocomplete="${auto}"></div>`;
  const head = `<div class="row" style="margin-bottom:14px"><span class="tile-ic"><svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span><div><h2>${tab === 'up' ? 'Create owner account' : tab === 'forgot' ? 'Reset password' : 'Owner sign in'}</h2><div class="mute sm">Only the owner can open the Owner app</div></div></div>`;
  let body;
  if (tab === 'up') body = `<form data-form="signup" novalidate>
      <div class="field"><label for="sname">Your name</label><input id="sname" name="name" autocomplete="name"></div>
      <div class="field"><label for="sgym">Gym name</label><input id="sgym" name="gym" autocomplete="organization" value="${esc(db.gym.name)}"></div>
      <div class="field"><label for="semail">Email</label><input id="semail" name="email" type="email" autocomplete="email" inputmode="email"></div>
      ${pw('spw', 'pw', 'Password', 'new-password')}${pw('spw2', 'pw2', 'Confirm password', 'new-password')}
      <p class="xs mute" style="margin:-4px 0 12px">At least 8 characters with a letter and a number.</p>
      <label class="row" style="margin:-2px 0 12px;align-items:flex-start"><input type="checkbox" name="keep" value="1" checked style="width:20px;height:20px;margin-top:2px"><span class="sm">Keep me signed in on this device</span></label>
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Create account</button></form>`;
  else if (tab === 'in') body = `<form data-form="signin" novalidate>
      <div class="field"><label for="iemail">Email</label><input id="iemail" name="email" type="email" autocomplete="username" inputmode="email" value="${esc(a.email)}"></div>
      ${pw('ipw', 'pw', 'Password', 'current-password')}
      <label class="row" style="margin:-2px 0 12px;align-items:flex-start"><input type="checkbox" name="keep" value="1" checked style="width:20px;height:20px;margin-top:2px"><span class="sm">Keep me signed in on this device</span></label>
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Sign in</button>
      <div class="row between" style="margin-top:12px"><button type="button" class="linkbtn" data-act="auth-tab" data-t="forgot">Forgot password?</button></div></form>`;
  else body = `<form data-form="recover" novalidate>
      <p class="sm mute" style="margin-bottom:12px">Enter the recovery code you saved when you created the account, then choose a new password.</p>
      <div class="field"><label for="rcode">Recovery code</label><input id="rcode" name="code" autocomplete="off" placeholder="XXXX-XXXX-XXXX-XXXX"></div>
      ${pw('rpw', 'pw', 'New password', 'new-password')}
      <div class="field err" id="aerr" role="alert"></div>
      <button class="btn primary block" type="submit">Set new password</button>
      <div class="row between wrap" style="margin-top:12px"><button type="button" class="linkbtn" data-act="auth-tab" data-t="in">Back to sign in</button><button type="button" class="linkbtn" data-act="erase-ask">Lost the code?</button></div></form>`;
  const exp = ui.expired && tab === 'in' ? '<div class="note" role="status" style="margin-bottom:12px">Your session ended. Sign in again to continue.</div>' : '';
  const restore = tab === 'up' ? `<div class="note" style="margin-top:14px"><b>Already have an account?</b> Your account is saved on the device you made it on. To sign in here, restore the backup file from that device (Admin > Data and account > Download backup).<div style="margin-top:10px"><label class="btn" for="authrestore" style="cursor:pointer">Restore from backup file</label><input id="authrestore" type="file" accept=".json,application/json" data-change="auth-restore" class="hide"></div></div>` : '';
  return `<div class="authcard card">${head}${exp}${body}${restore}
    <p class="note" style="margin-top:14px"><b>Demo note.</b> The account is saved in this browser. It locks the screen, but it cannot protect data the way a server does. A live gym needs sign-in checked on a server.</p></div>`;
}
function recoveryModal(code) {
  return `<div class="mh"><div><h2>Save your recovery code</h2><div class="mute sm">It is the only way to reset your password. It is shown once.</div></div></div>
  <div class="note" style="text-align:center;margin-bottom:12px"><div class="num" style="font-size:30px;letter-spacing:.06em;word-break:break-all" id="reccode">${esc(code)}</div></div>
  <div class="row wrap" style="margin-bottom:14px"><button class="btn sm" data-act="copyrec">Copy code</button></div>
  <label class="row" style="margin-bottom:14px;align-items:flex-start"><input type="checkbox" id="recok" data-change="recok" style="width:20px;height:20px;margin-top:2px"><span>I saved this code somewhere safe.</span></label>
  <button class="btn primary block" id="recgo" data-act="close" disabled>Continue to Owner app</button>`;
}

FORMS.signup = async (f, d) => {
  const err = t => { $('#aerr').textContent = t; };
  const name = (d.name || '').trim(), gym = (d.gym || '').trim(), email = (d.email || '').trim().toLowerCase();
  if (acc()) return err('An owner account already exists. Sign in instead.');
  if (name.length < 2) return err('Enter your name.');
  if (gym.length < 2) return err('Enter the gym name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return err('Enter a valid email address.');
  const pe = pwError(d.pw || ''); if (pe) return err(pe);
  if (d.pw !== d.pw2) return err('The two passwords do not match.');
  if (!cryptoOk()) return err('Secure sign up is not available in this browser.');
  const btn = $('button[type=submit]', f); btn.disabled = true; btn.textContent = 'Creating account...';
  try {
    const salt = b64e(rnd(16)), rsalt = b64e(rnd(16)), code = newRecovery();
    const a = { name, email, gym, salt, hash: await derive(d.pw, salt), rsalt, rhash: await derive(normRec(code), rsalt), created: Date.now() };
    saveAcc(a); db.gym.name = gym; audit('Owner account created', email); save(); startSession(a, !!d.keep); ui.fails = 0;
    render(); openModal(recoveryModal(code), { lock: true });
  } catch (e) { btn.disabled = false; btn.textContent = 'Create account'; err('Could not create the account. Please try again.'); }
};
FORMS.signin = async (f, d) => {
  const err = t => { $('#aerr').textContent = t; }, a = acc();
  const wait = (ui.lockUntil || 0) - Date.now();
  if (wait > 0) return err(`Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.`);
  if (!cryptoOk()) return err('Secure sign in is not available in this browser.');
  const btn = $('button[type=submit]', f); btn.disabled = true;
  let ok = false;
  try { ok = (d.email || '').trim().toLowerCase() === a.email && await derive(d.pw || '', a.salt) === a.hash; } catch (e) { }
  if (ok) { ui.fails = 0; startSession(a, !!d.keep); audit('Signed in', a.email); save(); render(); toast('Welcome back, ' + first(a.name)); return; }
  ui.fails = (ui.fails || 0) + 1;
  if (ui.fails >= 5) { ui.lockUntil = Date.now() + 30000; ui.fails = 0; }
  btn.disabled = false; err('Email or password is incorrect.');
};
FORMS.recover = async (f, d) => {
  const err = t => { $('#aerr').textContent = t; }, a = acc();
  const pe = pwError(d.pw || ''); if (pe) return err(pe);
  if (!cryptoOk()) return err('Secure reset is not available in this browser.');
  const btn = $('button[type=submit]', f); btn.disabled = true;
  let ok = false; try { ok = await derive(normRec(d.code), a.rsalt) === a.rhash; } catch (e) { }
  if (!ok) { btn.disabled = false; return err('That recovery code is not correct.'); }
  const code = newRecovery(), salt = b64e(rnd(16)), rsalt = b64e(rnd(16));
  const n = { ...a, salt, hash: await derive(d.pw, salt), rsalt, rhash: await derive(normRec(code), rsalt) };
  saveAcc(n); startSession(n, true); audit('Password reset with recovery code'); save(); ui.authTab = 'in'; render(); openModal(recoveryModal(code), { lock: true });
};
ACT['auth-tab'] = el => { ui.authTab = el.dataset.t; render(); };
CHANGE.recok = el => { $('#recgo').disabled = !el.checked; };
ACT.copyrec = () => (navigator.clipboard ? navigator.clipboard.writeText($('#reccode').textContent) : Promise.reject()).then(() => toast('Recovery code copied'), () => toast('Copy is blocked here. Write the code down.', true));
ACT.signout = () => { audit('Signed out', ui.session ? ui.session.email : ''); save(); endSession(); go('start'); toast('Signed out'); };
ACT['erase-ask'] = () => openModal(`<div class="mh"><h2>Erase owner account?</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:16px">This deletes the owner account and brings back the original sample data. You can then create a new owner account.</p><div class="row"><button class="btn danger grow" data-act="erase-yes">Erase and start over</button><button class="btn grow" data-act="close">Cancel</button></div>`);
ACT['erase-yes'] = () => { saveAcc(null); endSession(); resetDemo(); ui.authTab = 'in'; closeModal(); render(); toast('Owner account erased. Create a new one.'); };

/* Sign in on a new device or after the browser lost its data: restore a backup made while signed in.
   The backup carries the account's password hash, not the password, so the owner still has to sign in. */
CHANGE['auth-restore'] = el => {
  const f = el.files && el.files[0]; el.value = ''; if (!f) return;
  if (acc()) return toast('An owner account already exists here. Sign in instead.', true);
  if (f.size > 5e6) return toast('That file is too large to be a backup.', true);
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result), err = backupError(d), o = d && d.owner;
      if (err) return toast(err, true);
      if (!o || !o.email || !o.hash || !o.salt || !o.rhash || !o.rsalt) return toast('This backup has no owner account. Make a new backup from the Owner app, then try again.', true);
      ui.pending = d;
      openModal(`<div class="mh"><h2>Restore and sign in?</h2><button class="x" data-act="close" aria-label="Close">×</button></div><p class="mute" style="margin-bottom:12px">${esc(d.gym.name || 'Backup')} · owner ${esc(o.email)} · ${d.members.length} members</p><p style="margin-bottom:16px">This puts the gym and its owner account on this device. You will then sign in with the owner's password.</p><div class="row"><button class="btn primary grow" data-act="auth-restore-yes">Restore</button><button class="btn grow" data-act="close">Cancel</button></div>`);
    } catch (e) { toast('That file is not a valid backup.', true); }
  };
  r.onerror = () => toast('Could not read that file.', true); r.readAsText(f);
};
ACT['auth-restore-yes'] = () => {
  const d = ui.pending; ui.pending = null; if (!d || acc() || backupError(d) || !d.owner) return closeModal();
  const o = d.owner; delete d.owner; delete d.exportedAt;
  saveAcc({ name: o.name, email: o.email, gym: o.gym, salt: o.salt, hash: o.hash, rsalt: o.rsalt, rhash: o.rhash, created: o.created || Date.now() });
  db = d; ensureNotes(); ensurePins(); db.audit = db.audit || []; audit('Backup restored on a new device', o.email); commit(); ui.authTab = 'in'; ui.gate.sel = (db.members[0] || {}).id || ''; closeModal(); render(); toast('Restored. Sign in with the owner password.');
};

/* ================= Member app login: mobile number + PIN =================
   The owner gives each member a temporary PIN (shown in the member profile, sent on WhatsApp).
   First login makes the member choose their own PIN. Only a salted hash of it is kept. */
const MPIN_LOCK = 30000;
const trivialPin = p => /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p) || ['1212', '2580', '0852', '1122', '2000', '1004'].includes(p);
function randPin() { let p; do { p = String(Array.from(rnd(4), b => b % 10).join('')); } while (trivialPin(p)); return p; }
function ensurePins() { let n = 0; for (const m of db.members) if (!m.pinHash && !m.pin0) { m.pin0 = randPin(); m.pinEpoch = (m.pinEpoch || 0) + 1; n++; } return n; }
const memberByPhone = ph => db.members.find(x => x.phone === ph);
const demoPins = () => db.members.some(m => m.pin0 === '1234');
const appLink = () => { try { const c = CLOUD && cloud.gym ? cloud.gym.code : ''; return location.origin + location.pathname + (c ? '?g=' + c + '#portal' : ''); } catch (e) { return ''; } };
const loginText = m => `Hi ${first(m.name)}, welcome to ${db.gym.name}!\nOpen your member app: ${appLink()}\n${CLOUD && cloud.gym ? 'Gym code: ' + cloud.gym.code + '\n' : ''}Mobile number: ${m.phone}\nTemporary PIN: ${m.pin0}\nYou will be asked to choose your own PIN the first time you log in. Please do not share your PIN with anyone.`;
function pinProblem(p, p2, old) {
  if (!/^\d{4,6}$/.test(p || '')) return 'Use 4 to 6 digits for the PIN.';
  if (trivialPin(p)) return 'That PIN is too easy to guess. Avoid 1234, 0000 or repeated digits.';
  if (old && p === old) return 'Choose a PIN different from the temporary one.';
  if (p !== p2) return 'The two PINs do not match.';
  return '';
}
async function setMemberPin(m, pin) {
  const salt = b64e(rnd(16)); m.pinSalt = salt; m.pinHash = await derive(pin, salt); m.pinAt = Date.now(); delete m.pin0;
  audit('Member set an app PIN', m.name); commit();
}
async function pinMatches(m, pin) {
  if (m.pinHash) return (await derive(pin, m.pinSalt)) === m.pinHash;
  return !!m.pin0 && pin === m.pin0;
}
const pinWait = () => Math.ceil(((ui.mLock || 0) - Date.now()) / 1000);
function pinFail() { ui.mFails = (ui.mFails || 0) + 1; if (ui.mFails >= 5) { ui.mLock = Date.now() + MPIN_LOCK; ui.mFails = 0; } }

FORMS.plogin = async (f, d) => {
  const err = t => { $('#lerr').textContent = t; }, ph = (d.phone || '').trim(), pin = (d.pin || '').trim();
  if (pinWait() > 0) return err(`Too many tries. Wait ${pinWait()} seconds.`);
  if (!/^\d{10}$/.test(ph)) return err('Enter your 10 digit mobile number.');
  if (!/^\d{4,6}$/.test(pin)) return err('Enter your PIN (4 to 6 digits).');
  if (!cryptoOk()) return err('Secure login is not available in this browser.');
  const btn = $('button[type=submit]', f); btn.disabled = true;
  const m = memberByPhone(ph); let ok = false;
  try { ok = m ? await pinMatches(m, pin) : (await derive(pin, b64e(rnd(16))), false); } catch (e) { }
  if (!ok) { pinFail(); btn.disabled = false; return err('Mobile number or PIN is incorrect. Forgot your PIN? Use the link below.'); }
  ui.mFails = 0;
  if (!m.pinHash) { ui.setPin = m.id; render(); return; }
  ui.portal = m.id; render();
};
FORMS.psetpin = async (f, d) => {
  const err = t => { $('#perr').textContent = t; }, m = memberOf(ui.setPin);
  if (!m || !m.pin0) { ui.setPin = null; return render(); }
  const bad = pinProblem(d.pin, d.pin2, m.pin0); if (bad) return err(bad);
  const btn = $('button[type=submit]', f); btn.disabled = true;
  try { await setMemberPin(m, d.pin); } catch (e) { btn.disabled = false; return err('Could not save the PIN in this browser.'); }
  ui.setPin = null; ui.portal = m.id; render(); toast('Your PIN is set. Use it next time you log in.');
};
FORMS.pchange = async (f, d) => {
  const err = t => { $('#cerr').textContent = t; }, m = memberOf(ui.portal);
  if (!m) return;
  if (pinWait() > 0) return err(`Too many tries. Wait ${pinWait()} seconds.`);
  const bad = pinProblem(d.pin, d.pin2, d.old); if (bad) return err(bad);
  const btn = $('button[type=submit]', f); btn.disabled = true;
  let ok = false; try { ok = await pinMatches(m, d.old || ''); } catch (e) { }
  if (!ok) { pinFail(); btn.disabled = false; return err('Your current PIN is not correct.'); }
  ui.mFails = 0;
  try { await setMemberPin(m, d.pin); } catch (e) { btn.disabled = false; return err('Could not save the PIN.'); }
  closeModal(); render(); toast('PIN changed');
};
FORMS.pforgot = (f, d) => {
  const ph = (d.phone || '').trim(); if (!/^\d{10}$/.test(ph)) return void ($('#ferr').textContent = 'Enter your 10 digit mobile number.');
  const m = memberByPhone(ph);
  if (m && !db.alerts.some(a => a.type === 'pin' && a.memberId === m.id && !a.done && Date.now() - a.t < 600000))
    { addAlert({ type: 'pin', key: `pin:${m.id}:${Date.now()}`, memberId: m.id, title: `PIN reset asked: ${m.name}`, body: 'The member forgot the app PIN. Reset it in their profile and send the new PIN on WhatsApp.' }); save(); }
  ui.forgotDone = ph; render();
};
ACT['pin-forgot'] = () => { ui.forgot = true; ui.forgotDone = null; render(); };
ACT['pin-back'] = () => { ui.forgot = false; ui.forgotDone = null; ui.setPin = null; render(); };
ACT['pin-change'] = () => openModal(`<div class="mh"><div><h2>Change PIN</h2><div class="mute sm">Choose 4 to 6 digits</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <form data-form="pchange" novalidate>
    <div class="field"><label for="cpold">Current PIN</label><input id="cpold" name="old" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6"></div>
    <div class="field"><label for="cpnew">New PIN</label><input id="cpnew" name="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    <div class="field"><label for="cpnew2">Confirm new PIN</label><input id="cpnew2" name="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
    <div class="field err" id="cerr" role="alert"></div>
    <button class="btn primary block" type="submit">Save new PIN</button></form>`);
/* owner side */
ACT['pin-reset'] = el => {
  const m = memberOf(el.dataset.id); if (!m) return;
  m.pin0 = randPin(); m.pinEpoch = (m.pinEpoch || 0) + 1; delete m.pinHash; delete m.pinSalt; delete m.pinAt;
  db.alerts.filter(a => a.type === 'pin' && a.memberId === m.id).forEach(a => { a.done = true; });
  audit('Member PIN reset', m.name); commit(); openModal(memberModal(m.id)); toast('New temporary PIN created. Send it on WhatsApp.');
};
ACT['pin-send'] = el => { const m = memberOf(el.dataset.id); if (m && m.pin0) openWa(waLink(m.phone, loginText(m))); };
function appLoginBlock(m) {
  const set = !!m.pinHash;
  return `<div class="note" style="margin-bottom:16px"><b>Member app login</b>
    <div class="xs" style="margin:4px 0 10px">${set ? `${esc(first(m.name))} chose their own PIN${m.pinAt ? ' ' + ago(m.pinAt) : ''}. You cannot see it. If they forget it, reset it.` : `Login: mobile number <b>${esc(m.phone)}</b> and this temporary PIN. They choose their own PIN at first login.`}</div>
    ${set ? '' : `<div class="pinbig" aria-label="Temporary PIN">${esc(m.pin0 || '')}</div>`}
    <div class="row wrap">${set ? '' : `<button class="btn primary sm" data-act="pin-send" data-id="${m.id}">Send login details on WhatsApp</button>`}<button class="btn sm" data-act="pin-reset" data-id="${m.id}">Reset PIN</button></div></div>`;
}
