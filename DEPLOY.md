# DEPLOY — Live Receptionist Demo (Bright Smile Dental)

Exact steps to deploy this demo from the Asus. Nothing here needs a
password written in chat, a file, or the board: the Gemini key is
created in AI Studio and pasted in the Render dashboard only.

## 0. What you need

- The repo folder on this VM: `~/workspace/dominus-receptionist-live-demo/`
- David in front of the Asus, signed in to GitHub as `dominusaurelio24`
  (Chrome profile SUPERVISOR) and able to open Google AI Studio.
- About 30 minutes.

## 1. Create the public repo (GitHub web, Asus)

1. Open https://github.com/new in the SUPERVISOR profile.
2. Repository name: `dominus-receptionist-live-demo`
3. Description: `Live demo of the DOMINUS AI receptionist — fictional Miami dental clinic with a live chat.`
4. Visibility: **Public**.
5. Check **Add a README file** (it will be replaced by the push).
6. License: MIT (choose "MIT License" in the dropdown).
7. Click **Create repository**.

## 2. Push the code (Asus, PowerShell)

Copy the folder to the Asus first (from the VM):

```bash
scp -i ~/.ssh/id_ed25519_dominus \
  -o UserKnownHostsFile=~/.ssh/known_hosts_asus \
  -o ProxyCommand='nc -X connect -x hatch-egress-proxy:3130 %h %p' \
  -r ~/workspace/dominus-receptionist-live-demo \
  usuario@100.92.115.30:'C:\Users\usuario\'
```

On the Asus (PowerShell, inside the folder):

```powershell
cd C:\Users\usuario\dominus-receptionist-live-demo
git init
git add .
git commit -m "Live receptionist demo: Bright Smile Dental (Miami)"
git branch -M main
git remote add origin https://github.com/dominusaurelio24-a11y/dominus-receptionist-live-demo.git
git push -u origin main
```

(If git asks for credentials, sign in with the GitHub account in the browser — never paste a token in chat.)

## 3. Create the backend on Render (Asus, browser)

1. Open https://dashboard.render.com and sign in (dominusaurelio24).
2. **New + → Blueprint** and paste the repo URL:
   `https://github.com/dominusaurelio24-a11y/dominus-receptionist-live-demo`
   (Render reads `render.yaml` at the repo root.)
3. Service name: `dominus-receptionist-demo-backend`, plan **Free**, region Oregon.
4. Click **Apply**. Wait for the first deploy to go Live.

## 4. Set the Gemini key (Asus, browser — David)

1. Open https://aistudio.google.com/apikey in the SUPERVISOR profile.
2. **Create API key** (new key, any name, e.g. `dominus-receptionist-demo`).
3. In the Render dashboard, open the service →
   **Environment** → add `GEMINI_API_KEY` with the new key → **Save Changes**.
   (Render restarts the service. The key is never written in the repo,
   the board, or the chat.)
4. Optional: confirm the model — `GEMINI_MODEL` is already set to
   `gemini-flash-lite-latest` in `render.yaml` (same as Aura and the
   Comercial V1).

## 5. Turn on GitHub Pages (Asus, browser)

Repo → **Settings → Pages** → Source: **Deploy from a branch**,
branch `main`, folder `/ (root)` → **Save**. The site will be live at:

`https://dominusaurelio24-a11y.github.io/dominus-receptionist-live-demo/`

Note: the page calls the backend at the **same origin** when served
by Render, and at the Render backend URL when served by GitHub
Pages (same pattern as Aura: `RENDER_BACKEND_URL` in `js/chat.js`,
CORS is enabled on the backend). Both URLs serve the live demo:

- Pages: `https://dominusaurelio24-a11y.github.io/dominus-receptionist-live-demo/`
- Render: `https://dominus-receptionist-demo-backend.onrender.com`

**The link for the second-touch emails is the Pages URL** (short,
stable, and the one prospects expect). The Render URL works too.

## 6. Live verification (mandatory, 3 questions)

With the key set and the service Live, open the demo URL (the Pages
URL, or the Render URL) and ask in the chat, in this order. The page
speaks Spanish by default; verify in Spanish first, then switch to
English with the ES | EN toggle and check one answer there too.

1. **Price:** `¿Cuánto cuesta una limpieza?`
   Expected: desde $89, unos 60 minutos, and an offer to book it.
   (English: `How much is a cleaning?` → from $89, about 60 minutes.)
2. **Hours:** `¿Cuál es el horario?`
   Expected: lunes a viernes 8 AM–6 PM, sábado 9 AM–2 PM, domingo cerrado.
3. **Booking:** `Quiero reservar una cita` → answer
   `limpieza` → `mañana` → a time like `10 AM` → a name → a phone
   number → `sí` to the reminder.
   Expected: a confirmation with the service, day, time, name and a
   reference like `BSD-4821`, plus the reminder confirmation. The day
   for "mañana" must be the clinic's tomorrow in America/New_York
   (not the server's UTC date).

Check `GET /api/health` on the Render URL returns
`{"status":"ok","gemini":true,"model":"gemini-flash-lite-latest"}`.
If any answer is wrong, missing, or the health says `gemini:false`,
do not send the link to prospects: check the Render logs for
`Gemini request failed` and the `GEMINI_API_KEY` value in Environment.

## 7. After verification

- Give the Supervisor the live Render URL. The Supervisor updates
  the 33 paused second touches (lote 9 dic) to link the new demo
  and asks David for the whole-lot approval.
- Keep-alive: the Render free service sleeps when idle; the first
  chat after a pause can take ~30 s to wake up. That is the same
  behaviour as the other specialists.
