# Put the VX9 Gym app online (free hosting + your own domain)

This folder is the whole app. It has no build step. Upload the files as they are.
The files in this folder (index.html, sw.js, manifest.webmanifest, css, js, icons, fonts, vendor) must sit at the top level of the site, not inside another folder.

## Option A: Netlify Drop (fastest, no account setup beyond sign-up)
1. Go to app.netlify.com/drop on a computer and sign up for a free account.
2. Drag this unzipped folder onto the page. You get an https address in a minute.
3. Site settings > Domain management > Add a domain, then follow the DNS steps it shows.

## Option B: GitHub Pages (free, https, custom domain)
1. Create a GitHub account, then a new public repository (for example vx9-gym).
2. Add file > Upload files, drag in everything from this folder (including the hidden file .nojekyll), then Commit.
3. Settings > Pages > Build and deployment: Source "Deploy from a branch", Branch "main", folder "/ (root)". Save.
4. After a minute the app is live at https://YOUR-USERNAME.github.io/vx9-gym/
5. For your own domain: Settings > Pages > Custom domain, type it, Save, then tick "Enforce HTTPS" when it becomes available.

## Option C: Cloudflare Pages (free, fast in India)
1. Sign up at cloudflare.com, then Workers and Pages > Create > Pages > Upload assets.
2. Upload this folder, deploy, then Custom domains > Set up a domain.

## Domain name
1. Buy a name (for example vx9gym.in or vx9gym.com) from any registrar. Prices differ, so compare at the registrar before paying.
2. At the registrar's DNS page add the records your host shows. For GitHub Pages they are normally:
   - Four A records for the root name, pointing to 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153
   - One CNAME record for www, pointing to YOUR-USERNAME.github.io
   Netlify and Cloudflare show their own exact values, so copy those instead.
3. DNS can take from a few minutes up to a day. https turns on by itself once it finishes.

## Install on a phone
- Android (Chrome): open the site, tap "Install app" in the grey bar or the browser menu > Install app.
- iPhone (Safari): Share > Add to Home Screen.
- Installed apps open full screen, work offline, and the QR camera scanner works because the site is on https.

## Good to know
- Data still lives in each phone's browser. A phone you install on starts with the sample gym. To sign in as owner on a second phone, download a backup on the first one (Admin > Data and account > Download backup), then on the second phone choose Owner app > Restore from backup file and sign in with the same password. Live syncing across phones needs a database (the free Supabase plan is the route we discussed).
- Owner sign-in stays on for 30 days on each device ("Keep me signed in"). After that, or after Sign out, the owner signs in again with the email and password.
- A new domain is a new storage area, so anything saved on the old Claude preview does not carry over. Use Admin > Data and account > Backup to move data.
- Updates: upload the new files over the old ones. Open apps show a "Refresh" bar when a new version is ready.

## Online mode checklist

- `js/config.js` holds the Supabase URL and anon key. Leave it as is to run online, or empty it to run the offline demo.
- Supabase > Authentication > URL Configuration > Site URL = your live address (needed for password reset links).
- Test once on the live site: create a gym account, add a member, open `?g=CODE#portal` on another phone and log in with the temporary PIN.
