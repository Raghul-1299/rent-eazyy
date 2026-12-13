# Free full-stack demo hosting: GitHub + Render

Use a personal GitHub and Render account and a personal/authorized machine. Only use fictional data. Render free service is not production hosting: it sleeps after inactivity and its filesystem is ephemeral. SQLite data, uploaded images, orders and maintenance settings can reset on restarts/deploys. Do not accept real payments on this service. The local database is never uploaded to GitHub.

## Local preparation
In the V15 folder:
```powershell
npm.cmd pkg get version
npm.cmd test
npm.cmd install
npm.cmd run build
```
If the modern build fails, resolve it locally first. Run `npm.cmd start` with port 3015 after stopping the offline server and check the site. Install Git from https://git-scm.com/download/win if needed. Check `git --version`.

## GitHub
1. Sign into https://github.com/new . Create a **private**, empty repository `rent-eazyy` (no README, no license, no gitignore; the project already contains them).
2. In the V15 inner folder terminal, run `git status` first; if it belongs to another project, stop. Initialize only the V15 project. Substitute your actual GitHub username in the URL.
```powershell
git init
git add .
git status
git commit -m "Rent Eazyy V15 demo"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/rent-eazyy.git
git push -u origin main
```
Git may ask you to set your name/email or sign in via browser. Before committing, confirm `.env`, data/, SQLite files and node_modules/ are not in staged files. Do not add secrets or files from work repositories. If you already have a Rent Eazyy repo, use a clean checkout of that repo and merge code changes, not a force push.

## Render
1. Open https://dashboard.render.com/ and sign in; connect GitHub.
2. New → Web Service → connect the `rent-eazyy` repo; authorize just that repo. Select main branch. Root directory blank if package.json is at repository root.
3. Name `rent-eazyy-demo` (or unique available name). Runtime Node; region of your choice. Choose **Free** instance type. Build command `npm install && npm run build`. Start command `npm start`. Health check path `/api/health`. Auto-deploy on commit if desired.
4. Set env variables in the Render dashboard:
   - HOST = 0.0.0.0
   - PUBLIC_DEMO = 1
   - ADMIN_PASSWORD = your own long random password (at least 14 characters; not the default). Do not share it publicly.
   - NODE_VERSION = 24.11.1
   - PAYMENT_PROVIDER = mock
   - PORT: leave unset, Render supplies it.
5. Deploy. Watch logs for successful build and server start. Open the **actual** onrender.com URL Render assigns, using HTTPS. Check `/api/health` for version 15.0.0. Sign up with a fictional customer account; the local customer account is not seeded publicly. Admin login email is admin@rentedunga.demo, password is the environment variable you set.
6. Test PIN, catalogue, comparison, mock failure/success, admin payments and inventory. Only share URL for disposable demonstration. Public demo requires modern React build; offline preview is prohibited publicly.

Alternative: the included render.yaml can be deployed as a Blueprint. Its generated admin secret is available in your Render environment configuration. Manual steps above give more control.

## Updates
Admin product/stock/PIN/maintenance changes are saved in database and do not need a code deploy. Refresh other sessions to see changes. For code changes, work in the same GitHub repo, run tests, then:
```powershell
git add .
git commit -m "Describe the update"
git push origin main
```
Render builds the linked branch automatically if auto-deploy is enabled; otherwise choose Manual Deploy. Same URL; check deployment logs and health endpoint. Rollback if necessary. **Free SQLite data may reset on deployment**, including the maintenance switch. A persistent production DB and external maintenance page are required for guaranteed maintenance across releases. Do not assume uploading a new ZIP to your laptop changes a remote server. Back up demo data before replacing versions.

Official docs: https://render.com/docs/free , https://render.com/docs/your-first-deploy , https://render.com/docs/web-services .
