# 4-Minute Demo Script — Munim

**Before hitting Record:**
- Open the live link on a phone (or Chrome DevTools at `360px` width).
- In the **खाता (Ledger)** tab, tap **डेमो रीसेट** so both `Ramesh Kumar (Gali wala)` and `Ramesh Verma (Dukaan wala)` start clean.

---

### 0:00 – 0:45 | Why Munim Exists
- Show the mobile screen: one big centered Mic button, warm paper look, Hindi/English toggle, and the honesty line at the top (*"Munim galti kar sakta hai. Har entry aap confirm karte hain."*).
- Say: *"A kirana owner's hands are busy weighing groceries. Typing English spellings on a small phone slows them down. Munim lets them speak normal Hinglish and confirms every single rupee before saving."*

### 0:45 – 2:00 | Live Voice Entry + Two-Ramesh Disambiguation
1. Tap the Mic button and say:
   > **"Ramesh ne dedh sau ka saaman liya, chai biscuit"**
2. Because there are two Rameshs in the demo shop, Munim asks:
   > *"Kaun se Ramesh — Gali wala ya Dukaan wala?"*
3. Reply:
   > **"Gali wala Ramesh"**
4. Munim converts *"dedh sau"* to **₹150**, shows the yellow confirmation card (`Ramesh Kumar · ₹150 · Udhaar`), and asks: *"Ramesh Kumar, ₹150 udhaar, theek hai?"*
5. Say **"Haan, theek hai"** (or tap **हाँ, लिख दें**). Point out the **Undo** toast at the bottom.

### 2:00 – 3:00 | Deliberate Correction & Recovery + Daily Summary
1. Speak (or type in fallback if noisy) a mid-sentence correction:
   > **"Sunita ne 100 nahi, 200 rupaye diye"**
2. Point out that Munim ignored `100` and picked **₹200 Jama** (last value wins). Confirm it.
3. Ask:
   > **"Aaj kitna udhaar gaya?"**
4. Munim replies with today's IST udhaar, received total, and top 3 pending customers.

### 3:00 – 4:00 | WhatsApp Reminder & Saved Postgres Ledger
1. Say:
   > **"Sunita ko yaad dila do"**
2. Show the green WhatsApp draft card with polite Hinglish text, `"STOP"` opt-out, and **`WhatsApp par Bhejein`** (`wa.me`) button—explaining Munim **never** auto-sends messages.
3. Switch to the **खाता (Ledger)** tab, refresh the browser, and show that the saved entries are persisted in Postgres. End with a quick peek at Settings & Privacy (CSV export + Delete my data).
