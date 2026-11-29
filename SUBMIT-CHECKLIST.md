# Submit checklist — Quantum Pass (QoreChain Developer Fest)

**Deadline: 3 Dec 2026, 06:59 WIB.** Submit at https://build.qorechain.io/
(log in as Adi; registration already complete since 29 Nov 08:04).

## What the submission needs

| # | Item | Status |
|---|------|--------|
| 1 | Public repo (MIT/Apache) with the app + README | ✅ Ready — `quantum-pass/` (see ADI-STEPS.md for push commands) |
| 2 | Live app URL | ⏳ Needs deploy — `https://gemmaworks.web.id/qorechain-quantum-pass/` (nginx + files in `dist/`) |
| 3 | Hybrid-signed tx on Diana testnet + tx hash | ⏳ Needs Adi's phone — faucet + tap in QoreX (see ADI-STEPS.md step 2). The app + signing pipeline are verified; see proof below |
| 4 | Featured image 1200×630 | ✅ Ready — `quantum-pass-cover.png` |
| 5 | Demo video ≤ 3 min | ⏳ Needs Adi's phone (screen-record the live run) — script in ADI-STEPS.md step 3 |
| 6 | Testnet address (`qor1…`) for the submission form | ⏳ Adi's QoreX address (shown in the app after connect, and in QoreX) |

## Proof already in hand (29 Nov 2026)

- `npm run build` — clean (tsc + vite).
- `npm test` — **1 passed** (Playwright + official QoreX mock vs live Diana testnet).
- Captured hybrid-signed tx, verified offline with the official verifier
  (`@qorechain/qoresign` `verifyHybridTx`):
  `{"valid":true,"classical":true,"pq":{"valid":true,"signBytesVersion":"v2"}}`
- Tx SHA-256: `ABEB59BF6F4BD0841059F5FD8D70828DD17A36DEE83F0B5E09EB3375B8E27C30`
- Memo `Quantum Pass — GEMMA WORKS`, extension
  `/qorechain.pqc.v1.PQCHybridSignature`, fee 22,500 uqor, gas 150,000,
  sequence 6 (current), account 14708. Full bytes: `tests/captured-tx.json`.
- Mock account used: `qor1jrkmdcwgq94uaamx6zax2luewlhf7u4kgn3jrq`
  (public test mnemonic, index 1; 14.9 QOR, PQC key registered).

## Known limitation (honest)

The broadcast step could **not** be completed from this VM: the VM's egress
proxy stalls every HTTP POST (curl-proven: POST to example.com, httpbin and
the testnet REST all time out; GETs work). The wallet's signed bytes were
captured and verified instead — the tx is chain-acceptable (signatures
valid, sequence current, fee clears the minimum, funds sufficient). On
Adi's phone the same tap broadcasts normally, and the app's step 5 reads
the transaction back and shows the on-chain hybrid proof.
