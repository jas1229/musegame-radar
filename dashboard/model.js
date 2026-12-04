// radar-6 shared model: pure functions, no DOM, no network, no imports.
// Used by main.ts (Node) to build the board AND by dashboard/app.js to render it,
// so the page recomputes every implied value and farm plan exactly as board.json
// carries them. One implementation, two runtimes.
//
// VALUE MODEL (ridge regression, lambda = 10, fit at run time on the snapshot's
// own tokenised protocols, n = 128 with mcap_usd > 0):
//   ln(implied value) = b0 + b1*ln(family TVL) + b2*ln(1 + age in days)
//                       + b3 * clip(change_7d, -25, +50) / 10
//
// FAMILY TVL: DefiLlama splits one token's protocols across versions and
// sibling products (Aave V1/V2/V3/V4, SushiSwap / SushiSwap V3), but the
// token's market cap belongs to the whole family, not to one version's TVL.
// Family TVL is the sum of tvl_usd over every snapshot protocol that
// records the same token symbol as the protocol being scored; a protocol
// with no symbol (every pre-token row) takes its own TVL. Grouping uses
// only the symbol field, never the target: no target leakage, and no
// symbol group in this snapshot mixes two different CoinGecko ids. The
// correction touches only 6 of the 128 training rows, but those include
// Aave V2, whose single-version TVL ($91M) understates its family's
// $15.5B by 170x; on honest held-out tests it is the whole improvement
// (see NOTES.md). Age is days from listed_at to the snapshot's as_of
// date; a protocol with no listed_at takes the training median of
// ln(1+age); a protocol with no change_7d takes the training median
// change. change_7d is clipped to [-25, +50] because the fitted growth
// coefficient is negative (among tokenised protocols market cap is sticky
// while TVL moves, so steep TVL falls coincide with relatively high caps)
// and an unclipped crash would otherwise dominate the ranking; the clip
// bounds that term's influence to under one log unit.
//
// BOARD UNIVERSE: a protocol ranks only if it records no token (both
// gecko_id and symbol null) AND it is not a wrapped / staked / bridged
// product or a centralised exchange under the watchlist's own exclusion
// rule (category Bridge, Canonical Bridge, Liquid Staking, Liquid
// Restaking, Restaked BTC or CEX; name ending in a version marker; name
// carrying a whole word wrapped / staked / staking; name starting with an
// exchange's name). A CEX or a wrapped product records no token in
// DefiLlama yet has no token to launch and nothing to farm, so ranking
// one first would be a category error, not a discovery. The 40 watchlist
// protocols are all inside this universe; the board is the whole universe
// (198 rows on this snapshot), ranked by implied value.

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = [
  'Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini',
];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\bwrapped\b|\bstaked\b|\bstaking\b/i;

/** True when the protocol records no token and could plausibly launch one. */
function isEligible(p) {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const ex of EXCHANGE_PREFIXES) if (p.name.startsWith(ex)) return false;
  return true;
}

/** Whole days from listed_at (YYYY-MM-DD) to asOf (YYYY-MM-DD); null when unknown. */
function ageDays(p, asOf) {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf + 'T00:00:00Z') - Date.parse(p.listed_at + 'T00:00:00Z');
  return Math.max(0, Math.round(ms / 86400000));
}

function clipChange(chg) {
  return Math.max(-25, Math.min(50, chg));
}

/**
 * Family TVL: sum of tvl_usd over every protocol in the snapshot that
 * records the same token symbol. Returns a Map from symbol to summed TVL;
 * protocols with no symbol are absent (they take their own TVL).
 */
function familyTvlMap(protocols) {
  const map = new Map();
  for (const p of protocols) {
    if (p.symbol === null || p.symbol === undefined) continue;
    map.set(p.symbol, (map.get(p.symbol) || 0) + p.tvl_usd);
  }
  return map;
}

/** A protocol's family TVL: the summed TVL for its symbol, else its own TVL. */
function familyTvl(p, famMap) {
  if (p.symbol !== null && p.symbol !== undefined && famMap.has(p.symbol)) {
    return famMap.get(p.symbol);
  }
  return p.tvl_usd;
}

/** The four model features for a protocol, given the training medians. */
function features(p, asOf, medLogAge, medChange, famTvlValue) {
  const age = ageDays(p, asOf);
  const logAge = age === null ? medLogAge : Math.log1p(age);
  const chg = p.change_7d === null || p.change_7d === undefined ? medChange : p.change_7d;
  const tvl = famTvlValue === undefined || famTvlValue === null ? p.tvl_usd : famTvlValue;
  return [1, Math.log(tvl), logAge, clipChange(chg) / 10];
}

/** Ridge fit (lambda, no penalty on the intercept) by Gaussian elimination. */
function ridgeFit(X, y, lambda) {
  const d = X[0].length;
  const a = [];
  for (let i = 0; i < d; i++) {
    a.push(new Array(d + 1).fill(0));
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let k = 0; k < X.length; k++) s += X[k][i] * X[k][j];
      a[i][j] = s + (i === j && i !== 0 ? lambda : 0);
    }
    let s = 0;
    for (let k = 0; k < X.length; k++) s += X[k][i] * y[k];
    a[i][d] = s;
  }
  for (let col = 0; col < d; col++) {
    let piv = col;
    for (let r = col + 1; r < d; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
    const tmp = a[col]; a[col] = a[piv]; a[piv] = tmp;
    for (let r = 0; r < d; r++) {
      if (r === col) continue;
      const f = a[r][col] / a[col][col];
      for (let c = col; c <= d; c++) a[r][c] -= f * a[col][c];
    }
  }
  return a.map((row, i) => row[d] / a[i][i]);
}

/** Predicted ln(implied value) for a protocol under fitted coefficients. */
function predictLogValue(p, asOf, coef, medLogAge, medChange, famTvlValue) {
  const f = features(p, asOf, medLogAge, medChange, famTvlValue);
  let s = 0;
  for (let i = 0; i < f.length; i++) s += f[i] * coef[i];
  return s;
}

// ---------------------------------------------------------------- farm plans

const CORE = {
  Dexs: (r) => `Swap about $100 of ${r.chain}'s native asset for another token in ${r.name}'s pool, then add $100 as liquidity to a ${r.name} pool and keep the LP position open; expect about $1-$5 in gas and 15 minutes.`,
  Lending: (r) => `Supply about $200 of stablecoins to ${r.name}'s lending market on ${r.chain}, then borrow a small amount (under 30% of the collateral) and repay it within a week; gas about $2-$8, 20 minutes.`,
  Yield: (r) => `Deposit about $200 into ${r.name}'s highest-TVL vault on ${r.chain} and leave it for at least 4 weeks, claiming or compounding rewards weekly; gas about $2-$6, 15 minutes.`,
  'Yield Aggregator': (r) => `Deposit about $200 into ${r.name}'s highest-TVL vault on ${r.chain} and leave it for at least 4 weeks, claiming or compounding rewards weekly; gas about $2-$6, 15 minutes.`,
  RWA: (r) => `Buy about $200 of ${r.name}'s tokenised asset on ${r.chain} through its official mint or marketplace and hold it for at least a month; fees about $3-$10, 20 minutes.`,
  Bridge: (r) => `Bridge about $150 from ${r.chain} to another supported chain through ${r.name}'s official bridge, then bridge part of it back a week later; fees about $3-$12, 20 minutes.`,
  'Cross Chain Bridge': (r) => `Bridge about $150 from ${r.chain} to another supported chain through ${r.name}'s official bridge, then bridge part of it back a week later; fees about $3-$12, 20 minutes.`,
  Derivatives: (r) => `Open a small $50-$100 position on ${r.name} on ${r.chain}, set a stop-loss before confirming, and close the position within a week; gas about $2-$8, 20 minutes.`,
  Restaking: (r) => `Stake about $150 of ${r.chain}'s native asset through ${r.name} and hold the receipt token for at least 4 weeks without unstaking; gas about $2-$6, 15 minutes.`,
  'Liquid Staking': (r) => `Stake about $150 of ${r.chain}'s native asset through ${r.name} and hold the receipt token for at least 4 weeks without unstaking; gas about $2-$6, 15 minutes.`,
  CDP: (r) => `Lock about $200 of collateral in a ${r.name} vault on ${r.chain} and mint a small amount of its stablecoin, keeping collateral above 200% at all times; gas about $2-$8, 20 minutes.`,
  'CDP Manager': (r) => `Lock about $200 of collateral in a ${r.name} vault on ${r.chain} and mint a small amount of its stablecoin, keeping collateral above 200% at all times; gas about $2-$8, 20 minutes.`,
  'Basis Trading': (r) => `Deposit about $200 into ${r.name}'s basis strategy on ${r.chain} and hold the position for at least 4 weeks, checking funding rates weekly; gas about $2-$6, 15 minutes.`,
  'Risk Curators': (r) => `Allocate about $200 to a ${r.name} curated vault on ${r.chain} and leave it for at least 4 weeks, reviewing the curator's reports weekly; gas about $2-$6, 15 minutes.`,
  'Onchain Capital Allocator': (r) => `Allocate about $200 to a ${r.name} managed vault on ${r.chain} and leave it for at least 4 weeks, reviewing the allocation reports weekly; gas about $2-$6, 15 minutes.`,
  Payments: (r) => `Send two real payments totalling about $100 through ${r.name} on ${r.chain} in separate weeks, keeping the receipts; network fees about $1-$5, 10 minutes each.`,
  Chain: (r) => `Use ${r.name}'s chain: bridge about $100 onto it from ${r.chain} if needed, then make one transaction a week for 4 weeks in its main app; fees about $1-$5 per week, 10 minutes.`,
  Insurance: (r) => `Buy about $100 of cover from ${r.name} on ${r.chain} for a position you already hold, and keep the cover active for at least a month; premium plus gas about $5-$15, 20 minutes.`,
};
const CORE_DEFAULT = (r) => `Use ${r.name}'s main feature on ${r.chain} with about $100-$200, completing one full interaction end to end and confirming it on-chain; gas about $1-$8, 15 minutes.`;

/**
 * Six concrete farm steps for a board row. Every step names the protocol, a
 * real chain it runs on and a cost and a time; no step promises a token,
 * because none is confirmed. Deterministic in the row's snapshot fields.
 */
function farmStepsFor(row) {
  const r = {
    name: row.name,
    chain: row.chains && row.chains.length ? row.chains[0] : 'Ethereum',
    chain2: row.chains && row.chains.length > 1 ? row.chains[1] : null,
    cat: row.category || 'DeFi',
    tvl: row.tvl_usd,
  };
  const core = (CORE[r.cat] || CORE_DEFAULT)(r);
  const breadth = r.chain2
    ? `Repeat the core action once on ${r.chain2}, ${r.name}'s second chain, with about $50-$100, so activity is recorded on more than one chain; gas about $1-$5, 15 minutes.`
    : `Try a second feature of ${r.name} on ${r.chain} with about $50-$100, so activity covers more than one of its functions; gas about $1-$5, 15 minutes.`;
  const weeks = r.tvl >= 500000000 ? 8 : 4;
  return [
    `Set up a wallet on ${r.chain} and fund it with about $20 for gas plus the deposit below; confirm ${r.name}'s app address from its official site or docs before connecting, never from a search ad.`,
    core,
    `Repeat the core action once a week for at least ${weeks} weeks, varying the amount slightly each time, so the activity reads as sustained use rather than a single visit; about 15 minutes a week plus gas.`,
    breadth,
    `Keep a log of every wallet address, date, amount and transaction hash for ${r.name}, and export it monthly; no token is confirmed, so this log is the only proof of activity if a future distribution asks for it.`,
    `Check ${r.name}'s official announcements once a month for a token, points or snapshot update, and stop depositing if its TVL falls sharply or its contracts change; never share a seed phrase and never sign a blind approval.`,
  ];
}

// ---------------------------------------------------------------- formatting

function money(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(n);
}

function moneyFull(n) {
  return '$' + Math.round(n).toLocaleString('en-US');
}

// Shared with main.ts: in the browser this file runs as a classic script and
// sets window.RadarModel; main.ts imports it for its side effect and reads
// the same object off globalThis. One implementation, two runtimes.
globalThis.RadarModel = {
  EXCLUDED_CATEGORIES, EXCHANGE_PREFIXES, isEligible, ageDays, clipChange,
  familyTvlMap, familyTvl,
  features, ridgeFit, predictLogValue, farmStepsFor, money, moneyFull,
};
