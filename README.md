# DOMINUS — Live Receptionist Demo (Bright Smile Dental)

A live demo where a prospect can **try the receptionist as if they were the
clinic's customer**: a fictional Miami dental clinic page with a live chat.
The visitor asks for a price, the hours, or books an appointment — and the
receptionist answers with the clinic's real data, confirms the booking with
a reference, and offers a reminder the day before.

This is what the second-touch emails link to. It is **not** a console, not
an operator panel, not a CRM: the visitor sees a business page and a chat,
and they can use it.

- **Demo clinic:** Bright Smile Dental, 1234 SW 8th Street, Miami, FL 33135 — fictional. Services, prices, hours, address and phone are invented but realistic. No real appointment is booked and no payment is taken.
- **Frontend:** static site on GitHub Pages (English).
- **Backend:** Node + Express on Render (free), Gemini live via `GEMINI_API_KEY` — same pattern as Aura and the Comercial V1.
- **Fallback:** if the backend has no key or is down, the chat answers from the rule-based receptionist in the browser, with the same prices and the same booking flow — the demo never breaks.

## What the visitor can try

1. **A price:** "How much is a cleaning?" → from $89, 60 minutes.
2. **The hours:** "What are your hours?" → Mon–Fri 8 AM–6 PM, Sat 9 AM–2 PM, Sun closed.
3. **A booking:** "I want to book an appointment" → service, day, time, name, phone → confirmation with a reference (e.g. `BSD-4821`) and a reminder offer.
4. **Insurance, location, a human:** all answered from the clinic data.

## Run locally

```bash
cd server
npm install
cp .env.example .env   # add your GEMINI_API_KEY (never commit .env)
node server.js         # http://localhost:3000
```

Without a key, `/api/chat` answers 503 and the page falls back to the
rule-based receptionist. With a key, the chat answers through Gemini.

## Tests

```bash
node --test tests/
```

100+ tests: catalogue, booking flow, receptionist intents, HTTP
endpoints (health, catalog, chat validation, 503 without a key, and the
Gemini path with an injected fake model — the live Gemini call itself is
verified at deploy, see DEPLOY.md).

## Deploy

See [DEPLOY.md](DEPLOY.md) — exact steps on the Asus (create the public
repo, push, Render Blueprint, set the Gemini key in AI Studio, live
verification with 3 questions).

## License

MIT — see [LICENSE](LICENSE).
