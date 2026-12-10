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
- **Frontend:** static site on GitHub Pages (Spanish by default, English toggle).
- **Backend:** Node + Express on Render (free), Gemini live via `GEMINI_API_KEY` — same pattern as Aura and the Comercial V1.
- **Fallback:** if the backend has no key or is down, the chat answers from the rule-based receptionist in the browser, with the same prices and the same booking flow — the demo never breaks.

## What the visitor can try

The page speaks **Spanish by default**, with an **ES | EN toggle** in the top bar and in the chat header that switches the whole page and the chat without reloading. The receptionist (Sofía) answers in the visitor's language.

1. **A price:** "¿Cuánto cuesta una limpieza?" → desde $89, 60 minutos. (In English: "How much is a cleaning?" → from $89, 60 minutes.)
2. **The hours:** "¿Cuál es el horario?" → lun–vie 8 AM–6 PM, sáb 9 AM–2 PM, dom cerrado.
3. **A booking:** "Quiero reservar una cita" → servicio, día, hora, nombre, teléfono → confirmación con referencia (p. ej. `BSD-4821`) y oferta de recordatorio.
4. **Insurance, location, a human:** all answered from the clinic data, in either language.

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
