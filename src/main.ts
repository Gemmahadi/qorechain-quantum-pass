/**
 * Quantum Pass — QoreChain Developer Fest (Build Before Q-Day).
 *
 * One hybrid-signed transaction on the Diana testnet, sent through the
 * user's own QoreX wallet. The page never holds any key: QoreX shows the
 * decoded message, adds the ML-DSA-87 layer only the wallet can make,
 * signs with secp256k1 + ML-DSA-87, and broadcasts.
 *
 * Docs: https://docs.qorechain.io/qorex/dapp-integration/
 *       https://docs.qorechain.io/sdk/quickstart/
 */
import { createClient, fetchPqcStatus } from "@qorechain/sdk";
import {
  getQorexNative,
  hasQorexSignAndBroadcast,
  isQorexRejection,
  qorexSignAndBroadcast,
  validateQorexRequest,
} from "@qorechain/wallet-adapter";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";

// ─── Network (Diana testnet — fixed, never mainnet) ──────────────────────────
const CHAIN_ID = "qorechain-diana" as const;
const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER_TX = "https://explore.qore.network/tx/"; // toggle to Testnet on the page
const FAUCET = "https://dashboard.qorechain.io/faucet";
// Live URL of this app once deployed (used for the "Open in QoreX" deep link).
const APP_URL = "https://gemmaworks.web.id/qorechain-quantum-pass/";

// ─── The Quantum Pass transaction ────────────────────────────────────────────
// A 0.01 QOR self-transfer: the smallest honest demo of a hybrid-signed
// native transaction. Memo is shown on the QoreX approval sheet.
//
// Testing hook: ?amount_uqor=…&gas_limit=… overrides the defaults (used by
// the Playwright mock-wallet test against the shared public test account,
// whose balance cannot cover the default amount + fee). Defaults are what
// a real funded run uses.
const params = new URLSearchParams(location.search);
const SEND_AMOUNT_UQOR = params.get("amount_uqor") ?? "10000"; // 0.01 QOR (6 decimals)
const GAS_LIMIT = Number(params.get("gas_limit") ?? "300000"); // hybrid txs typically use 160k–240k gas
const MEMO = "Quantum Pass — GEMMA WORKS";

// ─── Minimal typing for what we use from window.qorex ───────────────────────
interface QorexKey {
  bech32Address: string;
  algo: string;
  name?: string;
}
interface QorexNative {
  capabilities?: string[];
  enable(chainId: string): Promise<void>;
  getKey(chainId: string): Promise<QorexKey>;
  signAndBroadcast(req: {
    chainId: string;
    messages: { typeUrl: string; value: Uint8Array }[];
    memo?: string;
    gasLimit?: number;
  }): Promise<{ txHash: string; code: number; height?: number; shield?: unknown }>;
}
declare global {
  interface Window {
    qorex?: {
      native?: QorexNative;
      evm?: { request(args: { method: string; params?: unknown[] }): Promise<unknown> };
    };
  }
}

// ─── DOM helpers ─────────────────────────────────────────────────────────────
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const setText = (id: string, html: string) => {
  $(id).innerHTML = html;
};
const setHidden = (id: string, hidden: boolean) => {
  $(id).hidden = hidden;
};

let address = "";
let evmAddress = "";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fmtQor(uqor: string): string {
  // uqor has 6 decimals.
  const n = BigInt(uqor);
  const whole = n / 1_000_000n;
  const frac = (n % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac} QOR` : `${whole} QOR`;
}

// ─── Step 1: detect QoreX ────────────────────────────────────────────────────
function detectQorex(): QorexNative | undefined {
  const native = window.qorex?.native ?? getQorexNative() as QorexNative | undefined;
  const link = $("open-in-qorex") as HTMLAnchorElement;
  link.href = `https://link.qore.network/browse?url=${encodeURIComponent(APP_URL)}`;
  if (!native) {
    setText("detect-status", `<span class="bad">✗ QoreX not detected on this page.</span>`);
    setHidden("no-wallet-help", false);
    return undefined;
  }
  // App 1.2.0 declares no capabilities; fall back to a method check.
  const hasSign =
    hasQorexSignAndBroadcast(native as never) ||
    typeof native.signAndBroadcast === "function";
  if (!hasSign) {
    setText(
      "detect-status",
      `<span class="warn">QoreX found, but this build does not expose signAndBroadcast — please update QoreX (needs app ≥ 1.2.1 / extension ≥ 0.3.5).</span>`,
    );
    return undefined;
  }
  const caps = native.capabilities?.length ? native.capabilities.join(", ") : "method present (capabilities not declared)";
  setText("detect-status", `<span class="ok">✓ QoreX detected.</span> Capabilities: <code>${caps}</code>`);
  ($("btn-connect") as HTMLButtonElement).disabled = false;
  return native;
}

// ─── Step 2: connect ─────────────────────────────────────────────────────────
async function connect(native: QorexNative) {
  setText("address", "Requesting connection in QoreX…");
  try {
    await native.enable(CHAIN_ID);
    const key = await native.getKey(CHAIN_ID);
    address = key.bech32Address;
    setText(
      "address",
      `Native address: <code>${address}</code> (algo: <code>${key.algo}</code>${key.name ? `, wallet: ${key.name}` : ""})`,
    );
    // EVM address (same 20 bytes, 0x form) — best effort, never fatal.
    try {
      const accounts = (await window.qorex?.evm?.request({ method: "eth_requestAccounts" })) as string[] | undefined;
      if (accounts?.[0]) {
        evmAddress = accounts[0];
        setText("evm-address", `EVM address: <code>${evmAddress}</code> (chain 9800)`);
      }
    } catch {
      setText("evm-address", "EVM address: not requested (native lane is what this app uses).");
    }
    await refreshBalanceAndPqc();
    ($("btn-send") as HTMLButtonElement).disabled = false;
  } catch (err) {
    setText(
      "address",
      `<span class="bad">Connection failed: ${err instanceof Error ? err.message : String(err)}</span> ` +
        `Make sure QoreX is switched to testnet (Settings → Use testnet → qorechain-diana) and try again.`,
    );
  }
}

// ─── Step 3: balance + PQC key status (read-only, public REST) ─────────────
async function refreshBalanceAndPqc() {
  const client = createClient({ endpoints: { rest: REST, rpc: RPC } });
  try {
    const res = await client.rest.getAllBalances(address);
    const qor = res.balances.find((b: { denom: string }) => b.denom === "uqor");
    setText(
      "balance",
      qor
        ? `Balance: <strong>${fmtQor(qor.amount)}</strong> (${qor.amount} uqor)`
        : `Balance: 0 QOR — claim the faucet first: <a href="${FAUCET}" target="_blank" rel="noreferrer">dashboard.qorechain.io/faucet</a>`,
    );
  } catch (err) {
    setText("balance", `<span class="warn">Could not read balance: ${err instanceof Error ? err.message : String(err)}</span>`);
  }
  try {
    const status = await fetchPqcStatus({ rest: REST, address });
    if (status.registered) {
      setText("pqc-status", `<span class="ok">✓ Post-quantum key registered on-chain</span> (ML-DSA-87, hybrid${status.possessionProven ? ", proof of possession verified" : ""}).`);
    } else {
      setText(
        "pqc-status",
        `Post-quantum key: <span class="warn">not registered yet</span> — QoreX registers it automatically with your first transaction, so just send below.`,
      );
    }
  } catch (err) {
    setText("pqc-status", `<span class="warn">Could not read PQC key status: ${err instanceof Error ? err.message : String(err)}</span>`);
  }
}

// ─── Step 4: send the hybrid-signed transaction ─────────────────────────────
async function send(native: QorexNative) {
  const btn = $("btn-send") as HTMLButtonElement;
  btn.disabled = true;
  setText("send-status", "Building the transaction… approve it in QoreX.");
  try {
    const msgValue = MsgSend.encode({
      fromAddress: address,
      toAddress: address,
      amount: [{ denom: "uqor", amount: SEND_AMOUNT_UQOR }],
    }).finish();
    const req = validateQorexRequest({
      chainId: CHAIN_ID,
      messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: msgValue }],
      memo: MEMO,
      gasLimit: GAS_LIMIT,
    });
    const res = await qorexSignAndBroadcast({ ...req, provider: native as never });
    if (res.code !== 0) {
      throw new Error(`Chain returned code ${res.code} for tx ${res.txHash}`);
    }
    const shield = String(res.shield ?? "");
    const shieldNote =
      shield === "shielded"
        ? `<span class="ok">✓ shielded — hybrid layer present</span>`
        : shield === "downgraded"
          ? `<span class="bad">⚠ DOWNGRADED — committed WITHOUT the hybrid layer. Report this.</span>`
          : `shield: <code>${shield || "n/a"}</code>`;
    setText(
      "send-status",
      `<span class="ok">✓ Broadcast!</span> Tx hash: <code>${res.txHash}</code>${res.height ? ` · height ${res.height}` : ""} · ${shieldNote}`,
    );
    await verifyTx(res.txHash, shield);
  } catch (err) {
    if (isQorexRejection(err)) {
      setText("send-status", `<span class="warn">Rejected in QoreX (code 4001) — no transaction was sent. Try again when ready.</span>`);
    } else {
      setText("send-status", `<span class="bad">Send failed: ${err instanceof Error ? err.message : String(err)}</span>`);
    }
  } finally {
    btn.disabled = false;
  }
}

// ─── Step 5: read the transaction back from the chain ───────────────────────
interface TxResponse {
  tx?: {
    body?: { memo?: string; extension_options?: { type_url: string }[] };
    auth_info?: { fee?: { amount?: { denom: string; amount: string }[] } };
  };
  tx_response?: {
    code?: number;
    height?: string;
    gas_used?: string;
    gas_wanted?: string;
    raw_log?: string;
  };
}

async function verifyTx(txHash: string, shield: string) {
  setText("tx-result", "Waiting for the transaction to land on-chain…");
  const url = `${REST}/cosmos/tx/v1beta1/txs/${txHash}`;
  let data: TxResponse | undefined;
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(url);
      const j = (await r.json()) as TxResponse & { code?: number; message?: string };
      if (j.tx_response) {
        data = j;
        break;
      }
    } catch {
      // keep polling
    }
    await sleep(1500);
  }
  if (!data?.tx_response) {
    setText(
      "tx-result",
      `<span class="warn">Broadcast succeeded, but the transaction is not visible on REST yet.</span> Check it directly: <a href="${EXPLORER_TX}${txHash}" target="_blank" rel="noreferrer">explorer</a> (toggle to Testnet) or <a href="${url}" target="_blank" rel="noreferrer">REST</a>.`,
    );
    return;
  }
  const resp = data.tx_response;
  const exts = (data.tx?.body?.extension_options ?? []).map((e) => e.type_url);
  const hasHybrid = exts.includes("/qorechain.pqc.v1.PQCHybridSignature");
  const fee = data.tx?.auth_info?.fee?.amount?.map((a) => `${a.amount} ${a.denom}`).join(", ") ?? "—";
  setText("tx-result", `<span class="ok">✓ Transaction confirmed on-chain.</span>`);
  setHidden("tx-details", false);
  setText("tx-hash", txHash);
  setText("tx-height", resp.height ?? "—");
  setText("tx-code", resp.code === 0 ? "0 (success)" : String(resp.code ?? "—"));
  setText("tx-gas", `${resp.gas_used ?? "—"} / ${resp.gas_wanted ?? "—"}`);
  setText("tx-fee", fee);
  setText(
    "tx-shield",
    shield === "shielded" ? "shielded (wallet report)" : shield || "n/a",
  );
  setText("tx-extensions", exts.length ? exts.join(", ") : "—");
  ($("tx-explorer") as HTMLAnchorElement).href = `${EXPLORER_TX}${txHash}`;
  ($("tx-rest") as HTMLAnchorElement).href = url;
  setText(
    "verify-note",
    hasHybrid
      ? `<span class="ok">✓ Hybrid layer verified on-chain: the committed transaction carries <code>/qorechain.pqc.v1.PQCHybridSignature</code> (secp256k1 + ML-DSA-87).</span>`
      : `<span class="warn">⚠ The committed transaction does NOT list the PQCHybridSignature extension — check the explorer before submitting this as proof.</span>`,
  );
}

// ─── Boot ────────────────────────────────────────────────────────────────────
const sendParams = $("send-params");
if (params.get("amount_uqor") || params.get("gas_limit")) {
  sendParams.textContent = ` (test override active: ${SEND_AMOUNT_UQOR} uqor, gas ${GAS_LIMIT})`;
}
const native = detectQorex();
if (native) {
  ($("btn-connect") as HTMLButtonElement).addEventListener("click", () => void connect(native));
  ($("btn-send") as HTMLButtonElement).addEventListener("click", () => void send(native));
  // Re-read balance if the user changes account/network in QoreX.
  window.addEventListener("qorex_keystorechange", () => {
    if (address) void refreshBalanceAndPqc();
  });
}
