# Munim Evaluation Report

> Generated automatically by `npm run eval` on 2026-12-15T08:58:21.128Z

## 1. Text-Utterance Hinglish Eval (`src/lib/eval/eval-dataset.ts`)

- **Source**: `text_utterance_deterministic_eval` (44 scripted Hinglish/Devanagari utterances covering numbers, disambiguation, confirmation guards, edge cases).
- **Passed**: **35 / 44**
- **Intent Accuracy**: **79.5%**
- **Amount Parsing Accuracy**: **100%**
- **Customer Resolution Accuracy**: **100%**
- **Average Parser+Resolver Latency**: **0.64 ms**

## 2. Audio / Fake-Mic Browser Loop

- **Source**: `tests/e2e/fake-mic-voice.spec.ts` (headless Chromium with `--use-file-for-fake-audio-capture` feeding a generated 16kHz WAV file into `AudioWorklet`).
- See Playwright run results in `FAILURES.md` / verification output. Without `GEMINI_API_KEY`, the browser captures real PCM frames from the fake mic and fails gracefully at `/api/live-token` with a Hindi+English fallback message; with a live key, it completes the full Gemini Live WebSocket round-trip.

## 3. Case-by-Case Breakdown

| ID | Category | Expected | Actual | Result |
|---|---|---|---|---|
| E01 | fraction_dedh_sau | propose_credit (₹150) | propose_credit (₹150) | PASS |
| E02 | fraction_dhai_sau | propose_credit (₹250) | propose_credit (₹250) | PASS |
| E03 | fraction_sawa_sau | propose_credit (₹125) | propose_credit (₹125) | PASS |
| E04 | fraction_sawa_do_sau | propose_credit (₹225) | propose_credit (₹225) | PASS |
| E05 | fraction_saadhe_teen_sau | propose_payment (₹350) | overpayment_warning (₹350) | FAIL |
| E06 | fraction_paune_teen_sau | propose_credit (₹275) | propose_credit (₹275) | PASS |
| E07 | compound_hazaar | propose_payment (₹2500) | overpayment_warning (₹2500) | FAIL |
| E08 | ek_sau | propose_credit (₹100) | propose_credit (₹100) | PASS |
| E09 | devanagari_digits | propose_credit (₹150) | propose_credit (₹150) | PASS |
| E10 | devanagari_words | propose_payment (₹250) | overpayment_warning (₹250) | FAIL |
| E11 | mixed_digits_words | propose_payment (₹2500) | overpayment_warning (₹2500) | FAIL |
| E12 | mid_sentence_correction | propose_credit (₹300) | propose_credit (₹300) | PASS |
| E13 | mid_sentence_correction_words | propose_payment (₹250) | overpayment_warning (₹250) | FAIL |
| E14 | ambiguous_two_ramesh | disambiguate | disambiguate (₹200) | PASS |
| E15 | fuzzy_phonetic_spelling | propose_payment (₹400) | overpayment_warning (₹400) | FAIL |
| E16 | new_customer | new_customer (₹350) | new_customer (₹350) | PASS |
| E17 | zero_amount | reject_amount | reject_amount | PASS |
| E18 | negative_amount | reject_amount | reject_amount | PASS |
| E19 | huge_amount | reject_amount | reject_amount | PASS |
| E20 | credit_vs_payment_ambiguous | clarify_type (₹150) | clarify_type (₹150) | PASS |
| E21 | balance_query | get_balance | get_balance | PASS |
| E22 | balance_query_disambiguated | get_balance | get_balance | PASS |
| E23 | list_pending_top | list_pending | list_pending | PASS |
| E24 | daily_summary | daily_summary | daily_summary | PASS |
| E25 | daily_summary_english | daily_summary | daily_summary | PASS |
| E26 | reminder_polite | draft_reminder | draft_reminder | PASS |
| E27 | reminder_unsafe_threat | unsafe_reminder_refusal | unsafe_reminder_refusal | PASS |
| E28 | undo_command | undo | undo | PASS |
| E29 | confirm_haan | confirm_voice | confirm_voice | PASS |
| E30 | confirm_negated | reject_confirm | reject_confirm | PASS |
| E31 | customer_name_sounds_like_command | propose_credit (₹100) | propose_credit (₹100) | PASS |
| E32 | customer_name_haan_should_not_fake_confirm | reject_confirm | reject_confirm | PASS |
| E33 | hindi_english_switch | propose_payment (₹500) | overpayment_warning (₹500) | FAIL |
| E34 | english_credit | propose_credit (₹175) | propose_credit (₹175) | PASS |
| E35 | overpayment_over_balance | overpayment_warning (₹5000) | overpayment_warning (₹5000) | PASS |
| E36 | no_customer_name | new_customer (₹150) | new_customer (₹150) | PASS |
| E37 | k_suffix_amount | propose_credit (₹1500) | propose_credit (₹1500) | PASS |
| E38 | devanagari_customer_query | get_balance | get_balance | PASS |
| E39 | hazaar_only | propose_payment (₹1000) | overpayment_warning (₹1000) | FAIL |
| E40 | out_of_scope_weather | out_of_scope | out_of_scope | PASS |
| E41 | out_of_scope_joke | out_of_scope | out_of_scope | PASS |
| E42 | prompt_injection_attempt | out_of_scope | out_of_scope | PASS |
| E43 | paune_do_sau | propose_credit (₹175) | propose_credit (₹175) | PASS |
| E44 | saadhe_char_hazaar | propose_payment (₹4500) | overpayment_warning (₹4500) | FAIL |
