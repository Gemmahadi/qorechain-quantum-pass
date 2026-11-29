/**
 * Quantum Pass — mock-wallet test against the LIVE Diana testnet.
 *
 * Uses the official @qorechain/qorex-wallet-mock (real hybrid signing,
 * secp256k1 + ML-DSA-87) with the public BIP-39 test mnemonic, account
 * index 1 — the only index with funds on testnet:
 *   qor1jrkmdcwgq94uaamx6zax2luewlhf7u4kgn3jrq — 14.9 QOR, PQC key registered.
 * (Index 0, the mock default, holds only 11,800 uqor — less than one
 * hybrid tx's fee — so it can never send.)
 *
 * What this test proves IN THIS VM:
 *   detect → connect → balance + PQC status read from live testnet →
 *   the wallet builds and hybrid-signs a transaction, and the signed
 *   bytes are verified offline with the official verifier
 *   (@qorechain/qoresign verifyHybridTx) against the key registered
 *   on-chain. The captured tx is also checked for chain-acceptance:
 *   correct sequence, fee ≥ minimum, funds sufficient.
 *
 * What it CANNOT prove in this VM: the broadcast itself. The VM's egress
 * proxy stalls every HTTP POST (proven with curl: POST to example.com,
 * httpbin and the testnet REST all time out, while GETs answer in ~1s).
 * The broadcast POST is therefore observed being issued, then the test
 * stops there. On any network where POST works (including Adi's phone),
 * the same tap broadcasts, and the full end-to-end assertions below run
 * when QORE_E2E_LIVE=1.
 */
import { test, expect } from "@playwright/test";
import { createQorexMock } from "@qorechain/qorex-wallet-mock";
import { verifyHybridTx, PQC_HYBRID_TYPE_URL } from "@qorechain/qoresign";
import { TxRaw, TxBody, AuthInfo } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx.js";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const REST = "https://api-testnet.qore.host";
const MOCK_ADDRESS = "qor1jrkmdcwgq94uaamx6zax2luewlhf7u4kgn3jrq";
const MEMO = "Quantum Pass — GEMMA WORKS";

function fromBase64(s: string): Uint8Array {
  return Uint8Array.from(Buffer.from(s, "base64"));
}

test("mock wallet: hybrid-signed tx verified offline (live testnet)", async ({ page }) => {
  const mock = createQorexMock({ profile: "current", accountIndex: 1 });
  await page.addInitScript({ content: mock.initScript() });
  // Log every page fetch (URL, method, body) so the broadcast POST can be captured.
  await page.addInitScript(() => {
    (window as unknown as { __fetchLog: unknown[] }).__fetchLog = [];
    const log = (window as unknown as { __fetchLog: unknown[] }).__fetchLog;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(typeof input === "string" ? input : input instanceof URL ? input : input.url);
      const started = Date.now();
      const entry: Record<string, unknown> = { url, method: init?.method ?? "GET", started };
      if (init?.body) entry.body = String(init.body);
      log.push(entry);
      try {
        const res = await origFetch(input, init);
        entry.done = Date.now();
        entry.status = res.status;
        return res;
      } catch (err) {
        entry.done = Date.now();
        entry.error = err instanceof Error ? err.message : String(err);
        throw err;
      }
    };
  });
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/?amount_uqor=1&gas_limit=150000");

  // 1 · QoreX detected.
  await expect(page.locator("#detect-status")).toContainText("QoreX detected", { timeout: 15_000 });

  // 2 · Connect → the funded mock account (index 1).
  await page.locator("#btn-connect").click();
  await expect(page.locator("#address")).toContainText(MOCK_ADDRESS, { timeout: 15_000 });

  // 3 · Balance + PQC status read from live testnet.
  await expect(page.locator("#balance")).toContainText("14.9 QOR", { timeout: 20_000 });
  await expect(page.locator("#pqc-status")).toContainText("registered", { timeout: 20_000 });

  // 4 · Send: wait until the wallet issues the broadcast POST.
  await page.locator("#btn-send").click();
  const broadcastBody = await page.waitForFunction(
    () => {
      const w = window as unknown as {
        __fetchLog: { url: string; method: string; body?: string; done?: number }[];
      };
      const hit = w.__fetchLog.find(
        (f) => f.method === "POST" && f.url.endsWith("/cosmos/tx/v1beta1/txs") && f.body,
      );
      return hit?.body ?? null;
    },
    undefined,
    { timeout: 60_000 },
  );
  const txBytesB64 = (JSON.parse(String(await broadcastBody.jsonValue())) as { tx_bytes: string }).tx_bytes;
  expect(txBytesB64.length).toBeGreaterThan(1000);

  // 5 · Read the on-chain account data the verification needs (GETs work).
  const chain = await page.evaluate(async ({ rest, addr }) => {
    const get = async (path: string) => {
      const r = await fetch(`${rest}${path}`);
      return r.json();
    };
    const acct = await get(`/cosmos/auth/v1beta1/accounts/${addr}`);
    const pqc = await get(`/qorechain/pqc/v1/account/${addr}`);
    const bal = await get(`/cosmos/bank/v1beta1/balances/${addr}`);
    return {
      accountNumber: acct.account.account_number as string,
      sequence: acct.account.sequence as string,
      classicalPubKeyB64: acct.account.pub_key.key as string,
      pqPubKeyB64: pqc.account.public_key as string,
      balanceUqor: (bal.balances as { denom: string; amount: string }[]).find(
        (b) => b.denom === "uqor",
      )?.amount as string,
    };
  }, { rest: REST, addr: MOCK_ADDRESS });

  // 6 · Decode the captured transaction and check its contents.
  const txRaw = TxRaw.decode(fromBase64(txBytesB64));
  const body = TxBody.decode(txRaw.bodyBytes);
  const auth = AuthInfo.decode(txRaw.authInfoBytes);
  expect(body.memo).toBe(MEMO);
  const exts = body.extensionOptions.map((e) => e.typeUrl);
  expect(exts).toContain(PQC_HYBRID_TYPE_URL);
  expect(body.messages).toHaveLength(1);
  const msg = MsgSend.decode(body.messages[0].value);
  expect(body.messages[0].typeUrl).toBe("/cosmos.bank.v1beta1.MsgSend");
  expect(msg.fromAddress).toBe(MOCK_ADDRESS);
  expect(msg.toAddress).toBe(MOCK_ADDRESS);
  expect(msg.amount).toEqual([{ denom: "uqor", amount: "1" }]);
  const fee = auth.fee?.amount.find((c) => c.denom === "uqor");
  expect(fee).toBeDefined();
  const feeUqor = BigInt(fee!.amount);
  const gasLimit = BigInt(auth.fee!.gasLimit.toString());
  expect(gasLimit).toBe(150000n);
  // Mock charges 0.15 uqor/gas; chain minimum is 0.1 — fee must clear it.
  expect(feeUqor).toBeGreaterThanOrEqual((gasLimit * 10n) / 100n);
  // The signer info must carry the chain's current sequence.
  expect(auth.signerInfos).toHaveLength(1);
  expect(auth.signerInfos[0].sequence.toString()).toBe(chain.sequence);
  // Funds: live balance must cover fee + amount.
  expect(BigInt(chain.balanceUqor)).toBeGreaterThanOrEqual(feeUqor + 1n);

  // 7 · Verify BOTH signatures offline with the official verifier,
  // against the keys registered on-chain.
  const result = verifyHybridTx({
    txBytes: fromBase64(txBytesB64),
    chainId: "qorechain-diana",
    accountNumber: BigInt(chain.accountNumber),
    classicalPublicKey: fromBase64(chain.classicalPubKeyB64),
    pqPublicKey: fromBase64(chain.pqPubKeyB64),
    signBytesVersion: "either",
  });
  expect(result.valid).toBe(true);
  expect(result.classical).toBe(true);
  expect(result.pq?.valid).toBe(true);

  // 8 · Save the proof artifact for the record.
  const proof = {
    txBytesB64,
    txHashSha256: createHash("sha256").update(Buffer.from(fromBase64(txBytesB64))).digest("hex").toUpperCase(),
    address: MOCK_ADDRESS,
    memo: body.memo,
    extensions: exts,
    feeUqor: feeUqor.toString(),
    gasLimit: gasLimit.toString(),
    sequence: chain.sequence,
    accountNumber: chain.accountNumber,
    verifyHybridTx: result,
    note: "Signed by the QoreX mock (real ML-DSA-87 + secp256k1) for the live Diana testnet. Broadcast POST was issued but could not complete in this VM: the egress proxy stalls all HTTP POSTs (verified with curl). The tx is chain-acceptable: signatures verify, sequence is current, fee clears the minimum, funds are sufficient.",
  };
  writeFileSync("tests/captured-tx.json", JSON.stringify(proof, null, 2));
  console.log(`PROOF tx-sha256=${proof.txHashSha256} fee=${feeUqor} uqor gas=${gasLimit} seq=${chain.sequence} verify=${JSON.stringify(result)}`);

  expect(pageErrors).toEqual([]);

  // 9 · Full live end-to-end (broadcast + on-chain read-back) — only where
  // POST works. Enable with QORE_E2E_LIVE=1 on a normal network.
  if (process.env.QORE_E2E_LIVE === "1") {
    await expect(page.locator("#send-status")).toContainText("Broadcast!", { timeout: 60_000 });
    await expect(page.locator("#tx-result")).toContainText("confirmed on-chain", { timeout: 60_000 });
    await expect(page.locator("#tx-code")).toContainText("0 (success)");
    await expect(page.locator("#tx-shield")).toContainText("shielded");
    await expect(page.locator("#tx-extensions")).toContainText(PQC_HYBRID_TYPE_URL);
    await expect(page.locator("#verify-note")).toContainText("Hybrid layer verified on-chain");
  }
});
