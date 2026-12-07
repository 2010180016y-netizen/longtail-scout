// Solana on-chain checks, straight from a public RPC. No wallet, no signing.
//
// Three facts decide most rug risk on a long-tail token and all three are public:
// mint authority (supply can be inflated), freeze authority (holders can be
// frozen), and how much of the supply sits in the top 10 wallets.

const RPCS = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet-beta.solana.com",
];

async function rpc(method, params, timeoutMs = 8000) {
  let last = "no endpoint";
  for (const url of RPCS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) {
        last = `HTTP ${res.status} from ${url}`;
        continue;
      }
      const body = await res.json();
      if (body.error) {
        last = body.error.message ?? "rpc error";
        continue;
      }
      return body.result ?? {};
    } catch (e) {
      last = `${e.name}: ${e.message}`;
    }
  }
  throw new Error(`rpc ${method} failed: ${last}`);
}

export async function mintRisk(mint) {
  const info = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const parsed = info?.value?.data?.parsed?.info ?? {};
  const supply = Number(parsed.supply ?? 0);
  const decimals = Number(parsed.decimals ?? 0);
  const mintAuthority = parsed.mintAuthority ?? null;
  const freezeAuthority = parsed.freezeAuthority ?? null;

  let amounts = [];
  let holdersError = null;
  try {
    const holders = await rpc("getTokenLargestAccounts", [mint], 6000);
    amounts = (holders?.value ?? [])
      .map((h) => Number(h.amount ?? 0))
      .sort((a, b) => b - a);
  } catch (e) {
    holdersError = e.message;
  }

  const top10 = amounts.slice(0, 10).reduce((a, b) => a + b, 0);
  const top10Pct = supply ? (top10 / supply) * 100 : null;
  const largestPct = supply && amounts.length ? (amounts[0] / supply) * 100 : null;

  const flags = [];
  if (mintAuthority) flags.push("mint authority live (check whether it is an issuer/program)");
  if (freezeAuthority) flags.push("freeze authority live (holders can be frozen)");
  if (top10Pct != null && top10Pct > 60) flags.push(`top-10 wallets hold ${top10Pct.toFixed(0)}%`);
  if (largestPct != null && largestPct > 25) flags.push(`largest wallet holds ${largestPct.toFixed(0)}%`);

  return {
    mint,
    supply: decimals ? supply / 10 ** decimals : supply,
    decimals,
    mint_authority: mintAuthority,
    freeze_authority: freezeAuthority,
    top10_holder_pct: top10Pct == null ? null : Math.round(top10Pct * 10) / 10,
    largest_holder_pct: largestPct == null ? null : Math.round(largestPct * 10) / 10,
    holders_available: amounts.length > 0,
    holders_error: holdersError,
    flags,
    checked: true,
  };
}
