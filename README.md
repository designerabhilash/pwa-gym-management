# VX9 Gym

A gym management app that runs in the browser and installs on a phone like a normal app. It covers the gym's front desk, the owner's dashboard, a member app and the gym's public website, all in one project with no build step.

> **Two modes.** With Supabase connected (`js/config.js` filled in), the app is **online**: each gym has its own account and shared database, so the owner, the front desk and every member phone see the same data. With `js/config.js` empty, it runs as an **offline demo** that saves data in the browser only, with the sample gym "Pulse Fitness Club". There is still no real WhatsApp sending and no real payment gateway. See [Online mode](#online-mode-supabase) and [Limits](#limits).

## What it does

**QR entry and exit**
- Each member has a rotating QR code that changes every 30 seconds, so a screenshot or a forwarded photo stops working.
- Printed passes with a fixed code are also supported.
- The gate shows a colour result: green welcome, yellow fee due (within grace days), red for expired, frozen, blocked or replaced passes.
- Card sharing alert: a code used to enter again while the member is already inside raises an alert for the owner, and the member is told too.
- Scan with the phone camera or type or paste a code. The camera works on https and on localhost.

**Scan confirmations (member knows what happened)**
- Every scan writes a notification to the member's app: checked in, checked out, entry not allowed, or "your card was scanned again". Every recorded payment adds a receipt notification with amount, mode, reference and receipt number.
- A banner with a short vibration appears in the Member app the moment a scan or payment happens. Two tabs or windows of the same browser stay in step.
- The gate result shows what the member was told and has a **Send on WhatsApp** button with the message ready.

**Fees and dues**
- Collect fees by Google Pay QR, Paytm QR, cash, card or other UPI, with an optional payment reference.
- **Payment QR:** the owner attaches the gym's Google Pay or Paytm QR in **Admin > Payment QR** (upload a picture and the app reads the UPI ID, or type it). The app then makes a QR for each member with the right amount and a note such as `PFC M012 Monthly`, so the owner can see in their UPI app which member paid. Payments taken this way are tagged **QR**.
- Members can pay from the Member app (QR, or an "open in UPI app" button on a phone), then send the 12 digit UPI reference. The owner sees it under **QR payments to confirm**, checks it in their UPI app and taps Confirm, which records the payment and renews the membership. A reference can only be used once.
- **Check against your UPI statement:** choose a statement file from Google Pay, Paytm or the bank, and the app shows which QR payments are in it.
- Pending dues, expiring memberships and receipts.
- **Fee reminders:** one at the number of days you set before the fee ends, one the day before, one on the day, then every few days after. The Member app shows a reminder card and a notification for each step. The owner gets a daily alert in the bell, a "Fee reminders for today" list in **Fees and dues** with a WhatsApp button per member, **Send all on WhatsApp** (one member at a time), and a summary to send to their own WhatsApp number. Set the timing and your number in **Admin > Settings**.
- Monthly CSV report of all new members and everyone who paid by Google Pay or Paytm. It opens cleanly in Excel.

**Owner app** (sign-in required)
- Dashboard: today's collection, pending dues, members inside now, expiring in 7 days.
- Charts you can hover, tap or click to read exact values, such as revenue for every month.
- Members, leads, freeze requests and alerts.
- Admin: reports, plans, trainers and classes, website text and brand colour, settings, activity log, backup and restore.

**Member app**
- Rotating QR, attendance, payment history, freeze requests.
- **Freeze is a perk of the long plans.** Only Half-yearly and Yearly members can request a freeze. Monthly and Quarterly members see a short note saying why, and the app also refuses the request on the owner's side. In **Admin > Plans** each plan has a "Members on this plan can request a freeze" tick, so you can change this. Plans saved before this change count as freeze-eligible when they run 180 days or more.
- **Login is mobile number + PIN.** There is no SMS or OTP, so it costs nothing to run.
  1. When a member is added, the app creates a random 4 digit **temporary PIN**. The owner sees it in the member profile and on the payment receipt, and taps **Send login details on WhatsApp** (mobile number, PIN and app link in the message).
  2. At the first login the member must choose **their own PIN** (4 to 6 digits; 1234, 0000 and repeated digits are refused). The temporary PIN is deleted and only a salted PBKDF2 hash of the new PIN is kept. The owner cannot see it.
  3. Members can **Change PIN** in the Member app.
  4. **Forgot PIN?** tells the front desk (a "PIN reset asked" alert for the owner) and offers a WhatsApp message to the gym. The owner taps **Reset PIN** in the member profile, which creates a new temporary PIN to send.
  5. Five wrong tries lock the login for 30 seconds. The "wrong number" and "wrong PIN" messages are the same, so nobody can find out who is a member.
- Demo data: sample members have the temporary PIN `1234`. The demo shortcut list disappears once those PINs are changed.

**Gym website**
- Hero, live stats, class timetable, plans, coaches, FAQ, location, and a membership enquiry form that creates a lead for the owner.
- Sticky "Join now" and "Call" bar on phones.

**Installable app (PWA)**
- Works offline after the first visit, with a home screen icon, full screen mode and a "Refresh" bar when a new version is ready.
- All libraries and fonts are bundled, so nothing loads from a CDN.

## Run it

You need only a static file server.

```bash
git clone https://github.com/YOUR-USERNAME/vx9-gym.git
cd vx9-gym
python3 -m http.server 8000
```

Open <http://localhost:8000>. Opening `index.html` by double-click will not work well, because service workers and the camera need `localhost` or https.

## Deploy

Upload the files as they are to any static host. They must sit at the top level of the site.

- **GitHub Pages:** Settings > Pages > Deploy from a branch > `main` / root.
- **Netlify:** drag the folder onto app.netlify.com/drop.
- **Cloudflare Pages:** Workers and Pages > Create > Pages > Upload assets.

For a custom domain, add the DNS records your host shows you. Full steps are in [DEPLOY.md](DEPLOY.md).

## Install on a phone

- **Android (Chrome):** tap **Install app**, or the browser menu > Install app.
- **iPhone (Safari):** Share > Add to Home Screen.

## Owner sign-in

- The owner creates an account with a name, gym name, email and password (at least 8 characters, with a letter and a number).
- A recovery code is shown once. It is the only way to reset a forgotten password.
- "Keep me signed in" is on by default and lasts 30 days from the last visit. After that, or after **Sign out**, the owner signs in again.
- Five wrong passwords lock sign-in for 30 seconds.
- Passwords are stored as PBKDF2-SHA256 hashes (150,000 rounds) using the browser's WebCrypto.
- To sign in on another phone, download a backup in **Admin > Data and account**, then choose **Restore from backup file** on the new phone's sign-up screen. The backup holds the password hash, never the password.

## Online mode (Supabase)

One free Supabase project serves every gym. Each gym owner signs up with an email and password and gets a private gym; nobody else can read it.

**Set up once (about 10 minutes)**

1. Create a project at <https://supabase.com>. The database design is already applied for the project `mdgeyqabamgnhktcvhyp`. For a new project, apply the migrations `vx9_core_tables`, `vx9_functions` and `vx9_public_site_and_leads`.
2. Put the project URL and the **anon** (public) key in `js/config.js`. Never put the `service_role` key anywhere in this app.
3. In Supabase, open **Authentication > URL Configuration** and set **Site URL** to the address where the app is hosted (for example your Netlify address). Password reset and confirmation links use it.
4. Optional: in **Authentication > Providers > Email**, turn off **Confirm email** so new owners get in right after sign-up. If it stays on, the owner must tap the link in the email first, and Supabase's built-in email sending is limited to a few messages an hour.
5. Upload the project to GitHub. Netlify deploys it. Open the site, choose **Owner app**, then **Create a gym account**.

**How it works**

- The owner app keeps the gym's data as one document in the database and saves a moment after each change. Two phones signed in as the same owner are kept in step, and if both edit at once the changes are merged, not overwritten. Offline edits wait on the phone and are sent when the connection returns. The status chip at the top shows **Saved online**, **Saving...** or **Offline**.
- Every gym gets a 6 character **gym code**. Members open the app with the gym link `https://your-site/?g=CODE#portal`. The WhatsApp login message includes the link and the code. The public website is `https://your-site/?g=CODE#website`.
- Members log in with mobile number and PIN. The owner gives a temporary PIN, the member picks their own at first login, and five wrong tries lock the login for five minutes. PINs are stored as bcrypt hashes. The owner can reset a PIN, which signs the member out everywhere.
- Members never write to the gym's data. Freeze requests, payment references, forgotten-PIN alerts and website enquiries arrive as events that the owner app picks up within about 12 seconds.
- Passwords are checked by Supabase Auth. Forgot password sends an email link that opens the new-password screen.
- All tables have row level security and no direct access. The app can only call the database functions listed in the migrations.

**Moving the data you already have.** On the sign-up screen choose **The data already on this device**, or sign up empty and use **Admin > Data and account > Restore from backup file**.

## Project structure

```
index.html              App shell and script order
manifest.webmanifest    PWA manifest
sw.js                   Service worker (offline cache)
css/                    app.css, fonts.css
js/
  util.js               Helpers and the shared handler registries
  store.js              Data, demo seed, fee and member logic, audit log
  charts.js             Interactive SVG bar charts, donut, horizontal bars
  views-start.js        App picker
  views-site.js         Public gym website
  views-portal.js       Member app
  views-desk.js         Gate, fees, members, leads, requests
  views-owner.js        Owner dashboard
  views-admin.js        Admin: reports, plans, team, website, settings, data
  auth.js               Owner sign up, sign in, sessions, recovery (offline demo), member PINs
  config.js             Supabase URL and public key (empty = offline demo)
  cloud.js              Online mode: sign-up and sign-in, saving, merging, member login, enquiries
  main.js               Routing, rendering, events
  pwa.js                Install button, update bar, service worker setup
vendor/                 qrcode-generator and jsQR (bundled)
fonts/  icons/          Bundled fonts and app icons
```

It is plain HTML, CSS and JavaScript. There is no framework and no build step.

## How the QR codes work

- Rotating code: `PFC.<member>.<version>.<30-second slot>.<hash>`. The gate accepts the current slot plus or minus one.
- Printed pass: `PFC.<member>.S<version>.pass.<hash>`. Reissuing a pass makes the old one show as replaced.
- Each member has their own secret, and the hash ties the code to it.

## Limits

- **The whole gym is saved as one document.** This is fine for a gym of a few hundred members. For very large gyms, split the data into real tables (members, payments, attendance) later.
- **Members need the gym link or code.** The member app and the website do not list gyms; this keeps one gym's members from browsing another.
- **Free Supabase projects pause after about a week without use.** Open the Supabase dashboard and click Restore, or upgrade. The first request after a pause is slow.
- **The app cannot see money arrive.** It has no link to Google Pay, Paytm or the bank, so a person confirms each QR payment after checking their own UPI app. Automatic matching needs a payment gateway or bank API.
- **No real messaging.** WhatsApp buttons open a chat with the message ready, and a person taps Send. Automatic reminders need the WhatsApp Business API, for example through the n8n workflow.
- **Owner devices should be private.** A signed-in owner phone holds a copy of the gym's data. Sign out on shared devices.
- **Backups hold member QR secrets and temporary PINs.** Keep backup files private.
- **Offline demo mode** keeps data only in that browser and the owner sign-in only locks the screen.

## Roadmap

- Automatic WhatsApp reminders on a schedule, and member list import from CSV.
- Real tables instead of one document, for large gyms.
- Automatic payment matching through a payment gateway (UPI webhooks).
- Push notifications to member phones.

## Licence

No licence has been chosen yet. Add a `LICENSE` file before making the repository public.
