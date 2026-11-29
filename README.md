# Quantum Pass — QoreChain Developer Fest

**Send one hybrid-signed transaction on the QoreChain Diana testnet, through
your own QoreX wallet.** Quantum Pass level, *Build Before Q-Day*
(4 Nov – 2 Dec 2026; submission closes **3 Dec 2026, 06:59 WIB**).

The app sends **0.01 QOR from your address back to itself** (`MsgSend`,
memo `Quantum Pass — GEMMA WORKS`, gas limit 300,000) and then reads the
transaction back from the chain, showing the hybrid proof:
`/qorechain.pqc.v1.PQCHybridSignature` in the committed transaction's
extension options, plus the wallet's `shielded` report.

The page **never holds any key**. QoreX shows the decoded message and fee,
adds the ML-DSA-87 layer only the wallet can make, signs with
secp256k1 + ML-DSA-87 (FIPS 204), and broadcasts.

## Live

- App (after deploy): https://gemmaworks.web.id/qorechain-quantum-pass/
- Network: `qorechain-diana` (EVM chain ID 9800) — testnet only, never mainnet
- REST: https://api-testnet.qore.host
- Explorer: https://explore.qore.network/tx/`<HASH>` (toggle to Testnet)
- Faucet: https://dashboard.qorechain.io/faucet (100 QOR per claim, 24 h cooldown)

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc + vite → dist/
npm test         # Playwright + official QoreX mock, against live testnet
```

Open the app **inside the QoreX app's dApp browser** (or with the QoreX
extension on desktop). QoreX must be switched to testnet first:
*Settings → Use testnet → qorechain-diana* — a page cannot switch the
network for you.

## What was verified (29 Nov 2026, from the VM)

Playwright + the official `@qorechain/qorex-wallet-mock`, against the live
Diana testnet — `npm test` passes (1 test, ~19 s). The mock signs with the
real algorithms from the public BIP-39 test mnemonic, account index 1
(`qor1jrkmdcwgq94uaamx6zax2luewlhf7u4kgn3jrq`, 14.9 QOR, PQC key
registered; index 0 holds only 11,800 uqor — less than one hybrid tx's fee).

Verified in the passing test:

- QoreX detected → connected → balance `14.9 QOR` + PQC key `registered`
  read from live testnet.
- The wallet issued a broadcast POST for a 1-uqor self-transfer
  (test override `?amount_uqor=1&gas_limit=150000`; the live default is
  0.01 QOR / 300,000 gas).
- The captured signed bytes were verified **offline** with the official
  verifier (`@qorechain/qoresign` `verifyHybridTx`) against the keys
  registered on-chain:
  `{"valid":true,"classical":true,"pq":{"valid":true,"signBytesVersion":"v2"}}`
- Captured tx SHA-256:
  `ABEB59BF6F4BD0841059F5FD8D70828DD17A36DEE83F0B5E09EB3375B8E27C30`
  — memo `Quantum Pass — GEMMA WORKS`, extension
  `/qorechain.pqc.v1.PQCHybridSignature`, fee 22,500 uqor, gas 150,000,
  sequence 6 (current), account 14708. Full bytes:
  [`tests/captured-tx.json`](tests/captured-tx.json).

**Not verified from the VM (and why): the broadcast itself.** This VM's
egress proxy stalls *every* HTTP POST (proven with curl: POST to
example.com, httpbin and the testnet REST all time out after 15–30 s,
while GETs answer in ~1 s). The broadcast POST is therefore observed
being issued with valid, chain-acceptable bytes, but its delivery to the
chain cannot complete here. On any normal network — including Adi's
phone — the same tap broadcasts, and the app's step 5 then reads the
transaction back and displays the on-chain hybrid proof. The full
end-to-end assertions in the test run with `QORE_E2E_LIVE=1` where POST
works.

## How it works

- `@qorechain/sdk@0.14.0` — reads (balances, PQC key status via
  `fetchPqcStatus`, the recommended REST route).
- `@qorechain/wallet-adapter@0.6.0` — `qorexSignAndBroadcast`
  (+ `validateQorexRequest`, `isQorexRejection`, `getQorexNative`).
- `cosmjs-types@0.9.0` — `MsgSend` protobuf encoding.
- `@qorechain/qorex-wallet-mock@0.1.0` + `@playwright/test@1.49` — tests.
- `@qorechain/qoresign@0.1.0` — offline verification of captured tx bytes.

Flow (5 steps in the UI): detect QoreX → connect (`enable` + `getKey`)
→ balance & PQC status → send (`signAndBroadcast`, memo + gas limit)
→ read back (REST tx lookup: code, gas used/wanted, fee, extension
options, shield badge, explorer + REST links).

Failure paths handled: QoreX missing (install links + deep link
`https://link.qore.network/browse?url=…`), wrong network, user rejection
(code 4001), insufficient funds (faucet link), `shield: downgraded`
(warned loudly — committed without the hybrid layer).

## Testing hook

`?amount_uqor=…&gas_limit=…` overrides the defaults (used by the test
against the shared public test account). Defaults are what a real funded
run uses: 10,000 uqor (0.01 QOR), gas 300,000.

## Test-only infrastructure (not shipped)

`tests/forward-proxy.mjs` + `global-setup.ts`/`global-teardown.ts` exist
only because Chromium in this VM cannot CONNECT through the Hatch egress
proxy (it picks the sandbox-rejected IPv4 `198.19.0.1` first; curl/Python
use IPv6). The proxy chains CONNECT the way curl does. The deployed app
needs none of this.

## License

MIT — see [LICENSE](LICENSE). Built by GEMMA WORKS.
