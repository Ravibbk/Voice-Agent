# Munim — 4-Minute Live Demo Script

**Setup before recording / presenting:**
- Open the live Render URL on phone (or 360px mobile viewport) 30 seconds early—or show the `"Munim ko jagaa rahe hain..."` warm-up screen if cold-starting.
- Ensure Demo Mode is reset (`Ledger -> Reset Demo`) so both `Ramesh Kumar (Gali wala)` and `Ramesh Verma (Dukaan wala)` are visible.

---

### Minute 0:00 – 0:45 | Problem & First Impression
1. Show the mobile screen: one big thumb-reachable Mic button, warm khata paper theme, Hindi/English toggle, and `"Munim galti kar sakta hai. Har entry aap confirm karte hain."`
2. Briefly explain why voice: hands busy at the counter, mixed Hinglish speech (`dedh sau`, `saadhe teen sau`), and confirmation before any money write.

### Minute 0:45 – 2:00 | Core Voice Flow + Ambiguity Handling (Deliberate Edge Case)
1. Tap the Mic button and say:
   > **"Ramesh ne dedh sau ka saaman liya, chai biscuit"**
2. **Expected recovery (two Rameshs in demo shop)**: Munim asks:
   > *"Kaun se Ramesh — Gali wala ya Dukaan wala?"*
3. Reply:
   > **"Gali wala Ramesh"**
4. Munim proposes `Ramesh Kumar · ₹150 · Udhaar` on the yellow confirmation card and reads back: *"Ramesh Kumar, ₹150 udhaar, theek hai?"*
5. Tap **Haan, लिख दें** (or say **"Haan, theek hai"**).
6. Point out the **Undo toast** at the bottom—explain that every write is idempotent and reversible.

### Minute 2:00 – 3:00 | Deliberate Failure & Recovery + Payment
1. Deliberate correction mid-sentence (or voice fallback): say/type:
   > **"Sunita ne 100 nahi, 200 rupaye diye"**
2. Show Munim parsed **₹200 Jama** (last value wins) on the confirmation card. Confirm it.
3. Ask:
   > **"Aaj kitna udhaar gaya?"**
4. Munim speaks the IST daily summary (given, received, top 3 pending).

### Minute 3:00 – 4:00 | WhatsApp Reminder & Saved Postgres Ledger
1. Say:
   > **"Sunita ko yaad dila do"**
2. Show the green WhatsApp draft card with polite Hinglish text + `"STOP"` opt-out + **`WhatsApp par Bhejein`** (`wa.me`) button. Emphasize Munim **never** auto-sends.
3. Switch to the **खाता (Ledger)** tab, refresh the page to prove the new entries persisted in Postgres, and show Settings & Privacy (CSV export + DPDP Delete my data).

