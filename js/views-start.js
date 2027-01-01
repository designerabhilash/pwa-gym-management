'use strict';
/* Start screen: pick the Member app, the Owner app or the public website. */
function startView() {
  const g = db.gym, ic = {
    member: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    owner: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    site: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>'
  };
  const app = (to, k, title, pill, text) => `<button class="card app" data-act="go" data-to="${to}"><span class="tile-ic">${ic[k]}</span><span class="pill info" style="align-self:flex-start">${pill}</span><h3>${title}</h3><span class="mute sm">${text}</span><span class="btn primary sm" style="align-self:flex-start">Open</span></button>`;
  return `<div class="launch">
    <section class="site-hero"><span class="kick">${esc(CLOUD ? (cloud.gym ? g.name : (cloud.guest && cloud.guest.name) || 'Gym app') : g.name + ' · demo')}</span><h1>Choose an app</h1>
      <p>Members and owners use different apps.${CLOUD ? '' : ' Open each one to try it, or take the guided tour.'}</p>
      ${CLOUD ? '' : '<div class="row wrap"><button class="btn primary" data-act="guide">Take the tour</button></div>'}</section>
    <div class="apps" style="margin-top:14px">
      ${app('portal', 'member', 'Member app', 'For members', 'Live QR gate pass, attendance, fee date, payment history and freeze requests.')}
      ${app('owner', 'owner', 'Owner app', 'Owner sign in required', 'Dashboard, gate scanner, fees and dues, members, leads and freeze approvals.')}
      ${app('website', 'site', 'Gym website', 'For the public', 'Plans, classes, coaches and the free trial form. Leads go to the Owner app.')}
    </div>
    ${CLOUD ? '' : `<p class="note" style="margin-top:14px">In this demo both apps share the sample data saved in this browser, so a freeze request sent from the Member app shows up in the Owner app. A live gym needs a server so each phone shares one database.</p>`}
  </div>`;
}
