'use strict';
/* Public gym website. Section order follows what converts: announcement, hero with two actions, live numbers,
   classes, reasons to join, plans, coaches, where and when, questions, one short enquiry form. */
const BRAND_COLORS = [['#2447f5', 'Cobalt'], ['#c4162a', 'Crimson'], ['#0b7a4b', 'Emerald'], ['#6d28d9', 'Violet'], ['#c2410c', 'Burnt orange'], ['#0a0a0a', 'Ink black']];
const siteDefaults = () => ({
  announce: { on: true, text: 'Free first visit for new members. No payment needed.' },
  headline: 'Stronger every week',
  sub: 'Strength floor, group classes and coaches who know your name. Open your QR at the door, train, and go home.',
  hours: 'Open 5:30 am to 10 pm, every day',
  address: '', email: '', since: new Date().getFullYear() - 5, accent: '#2447f5',
  features: [
    { t: 'Full strength floor', d: 'Racks, free weights and machines for every level.' },
    { t: 'Group classes', d: 'Bhangra, aerobics and functional training with our coaches.' },
    { t: 'QR entry', d: 'Open the pass on your phone. No cards to carry or lose.' },
    { t: 'Honest pricing', d: 'Pay by Google Pay, Paytm, cash or card. A receipt every time.' },
    { t: 'Freeze when you travel', d: '{freeze_plans} members can pause for up to {freeze_max} days.' }
  ],
  faqs: [
    { q: 'How much does membership cost?', a: 'Plans start at {min_price} for {min_days} days. Pay at the front desk by Google Pay, Paytm, cash or card.' },
    { q: 'I am new to the gym. Where do I begin?', a: 'Book a free first visit. A coach walks you through the floor and suggests a simple starting plan.' },
    { q: 'Can I freeze my plan?', a: 'Yes, on the {freeze_plans} plans, for {freeze_min} to {freeze_max} days. Other plans cannot be frozen. Send the request from the member app and the front desk approves it.' },
    { q: 'What are the opening hours?', a: '{hours}.' },
    { q: 'Do you offer personal training?', a: 'Yes. Choose Personal training in the enquiry form or ask a coach at the front desk.' },
    { q: 'How does QR entry work?', a: 'Your phone shows a QR that changes every 30 seconds. Scan it at the gate. Green means welcome, yellow means your fee is due.' }
  ]
});
const siteCfg = () => ({ ...siteDefaults(), ...(db.site || {}), announce: { ...siteDefaults().announce, ...((db.site || {}).announce || {}) } });
function siteFill(s) {
  const cheapest = db.plans.slice().sort((a, b) => a.price - b.price)[0], g = db.gym, c = siteCfg();
  return String(s).replace(/\{(\w+)\}/g, (all, k) => ({ min_price: cheapest ? inr(cheapest.price) : '', min_days: cheapest ? cheapest.days : '', freeze_min: g.freezeMin, freeze_max: g.freezeMax, freeze_plans: freezePlanNames(), hours: c.hours, phone: g.phone, gym: g.name }[k] ?? all));
}
const mapsUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const interestOptions = () => ['Gym membership', 'Personal training', ...Array.from(new Set(db.classes.map(c => c.name)))];

function siteView() {
  const g = db.gym, c = siteCfg(), brand = BRAND_COLORS.some(x => x[0] === c.accent) ? c.accent : '#2447f5';
  const vars = `--accent:${brand};--accent-ink:#fff;--accent-soft:color-mix(in srgb,${brand} 14%,var(--card));--bar:color-mix(in srgb,${brand} 30%,var(--card));--hero-bg:color-mix(in srgb,${brand} 52%,#0a0a0a)`;
  const place = c.address || [g.name, g.area].filter(Boolean).join(', ');
  const plans = db.plans.map(p => `
    <article class="card plan ${p.tag ? 'pick' : ''}">
      ${p.tag ? `<span class="pill info tag">${esc(p.tag)}</span>` : ''}
      <h3>${esc(p.name)}</h3>
      <div><div class="num price">${inr(p.price)}</div><div class="mute sm">${p.days} days · about ${inr(p.price / (p.days / 30))} a month</div></div>
      <ul>${(p.perks || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <button class="btn ${p.tag ? 'primary' : ''} block" data-act="scroll" data-to="enquire">Join ${esc(p.name)}</button>
    </article>`).join('');
  const classes = db.classes.map(cl => `
    <div class="cls"><span class="num time">${esc(cl.time)}</span><b>${esc(cl.name)}</b><span class="pill mute">${esc(cl.days)}</span><span class="mute sm">with ${esc(cl.trainer)}</span></div>`).join('');
  const why = c.features.map(f => `<li><span class="tick" aria-hidden="true"></span><div><b>${esc(siteFill(f.t))}</b>${f.d ? `<div class="sm mute">${esc(siteFill(f.d))}</div>` : ''}</div></li>`).join('');
  const faqs = c.faqs.map(f => `<details class="faq"><summary>${esc(siteFill(f.q))}</summary><p>${esc(siteFill(f.a))}</p></details>`).join('');
  const trainers = db.trainers.map(t => `
    <article class="card trainer">${avatar(t.name, 'lg')}<div><h3>${esc(t.name)}</h3><div class="sm mute">${esc(t.role)}</div></div><div class="sm">${t.years} years coaching</div></article>`).join('');
  const done = ui.trialDone;
  const form = done ? `
    <div class="stack"><span class="pill ok" style="align-self:flex-start">Enquiry received</span>
      <h3>Thanks, ${esc(first(done.name))}. We will call you within a day.</h3>
      <p class="mute">You asked about ${esc(done.goal.toLowerCase())}, ${esc(done.slot.toLowerCase())} slot. ${CLOUD ? 'The gym has your number and will call you.' : 'In this demo the enquiry is already waiting in the Owner app, under Leads.'}</p>
      <div class="row wrap">${CLOUD ? '' : '<button class="btn primary" data-act="go" data-to="leads">See it in the Owner app</button>'}<button class="btn" data-act="trial-again">Send another enquiry</button></div></div>` : `
    <form data-form="trial" novalidate>
      <div class="field"><label for="tname">Your name</label><input id="tname" name="name" autocomplete="name" placeholder="Aman Verma" required></div>
      <div class="field"><label for="tphone">Phone number</label><input id="tphone" name="phone" inputmode="numeric" autocomplete="tel" placeholder="10 digit number" maxlength="10" required></div>
      <div class="field"><label for="temail">Email <span class="opt">optional</span></label><input id="temail" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></div>
      <div class="field"><label for="tgoal">I am interested in</label><select id="tgoal" name="goal">${interestOptions().map(o => `<option>${esc(o)}</option>`).join('')}</select></div>
      <div class="field"><label for="tslot">Best time to train</label><select id="tslot" name="slot"><option>Morning</option><option>Evening</option></select></div>
      <div class="field err" id="terr" role="alert"></div>
      <button class="btn primary block" type="submit">Enquire about membership</button>
      <p class="xs mute" style="margin-top:10px">We only use your number to call you about this enquiry.</p>
    </form>`;
  return `<div class="site" style="${vars}">
    ${c.announce.on && c.announce.text ? `<div class="announce">${esc(siteFill(c.announce.text))}</div>` : ''}
    <section class="site-hero">
      <span class="kick">${esc([g.name, g.area].filter(Boolean).join(' · '))}</span>
      <h1>${esc(c.headline)}</h1>
      <p>${esc(siteFill(c.sub))}</p>
      <div class="row wrap"><button class="btn primary" data-act="scroll" data-to="enquire">Join now</button><button class="btn ghost" data-act="scroll" data-to="plans">See plans</button></div>
      ${db.members.length || db.classes.length || db.trainers.length ? `<div class="stats"><div><b>${db.members.length}</b><span>Members trained</span></div><div><b>${db.classes.length}</b><span>Group classes</span></div><div><b>${db.trainers.length}</b><span>Expert coaches</span></div><div><b>${Math.max(1, new Date().getFullYear() - c.since)}+</b><span>Years in fitness</span></div></div>` : ''}
    </section>
    <div class="sec-h"><h2>Train your way</h2><span class="mute sm">Weekly class timetable</span></div>
    <div class="card">${classes || '<div class="empty">Timetable coming soon.</div>'}</div>
    <div class="sec-h"><h2>Why ${esc(g.name)}</h2></div>
    <ul class="why card">${why}</ul>
    <div class="sec-h" id="plans"><h2>Plans</h2><span class="mute sm">Pay by Google Pay, Paytm, cash or card</span></div>
    <div class="plans">${plans}</div>
    <div class="sec-h"><h2>Meet your coaches</h2></div>
    <div class="trainers">${trainers || '<div class="card empty">Coaches coming soon.</div>'}</div>
    <div class="sec-h"><h2>Find us</h2></div>
    <div class="card where"><div><b>${esc(place)}</b><div class="mute sm">${esc(siteFill(c.hours))}</div>${c.email ? `<div class="sm" style="margin-top:6px">${esc(c.email)}</div>` : ''}</div>
      <div class="row wrap"><a class="btn" href="tel:${esc(String(g.phone).replace(/[^0-9+]/g, ''))}">Call the front desk</a><a class="btn" target="_blank" rel="noopener" href="${mapsUrl(place)}">Open in Google Maps</a></div></div>
    <div class="sec-h"><h2>Questions, answered</h2></div>
    <div class="card faqs">${faqs}</div>
    <div class="sec-h" id="enquire"><h2>Membership enquiry</h2><span class="mute sm">Your first visit is free</span></div>
    <div class="card" style="max-width:560px">${form}</div>
    ${CLOUD ? '' : '<p class="xs mute" style="margin-top:22px">Sample business and sample content for this demo. Every name and number is made up.</p>'}
    <div class="site-cta"><button class="btn primary" data-act="scroll" data-to="enquire">Join now</button><a class="btn" href="tel:${esc(String(g.phone).replace(/[^0-9+]/g, ''))}">Call</a></div>
  </div>`;
}

/* the floating Join now bar only appears once the hero has scrolled out of view */
function setupSiteCta() {
  const h = document.querySelector('.site-hero'), c = document.querySelector('.site-cta');
  if (!h || !c || !window.IntersectionObserver) return;
  c.hidden = true;
  new IntersectionObserver(([e]) => { c.hidden = e.isIntersecting; }).observe(h);
}
