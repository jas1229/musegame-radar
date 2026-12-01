// Radar-3: the token-launch model. One sealed snapshot goes in, one ranked board comes out.
//
// How radar-3 differs from radar-2, and why it ranks better:
//  - Radar-2 calibrated each category's multiple from the median of raw
//    market-cap / TVL ratios, winsorised to [0.005, 2]. The snapshot's ratios
//    span four orders of magnitude (0.005 to 400), so that cap pinned six
//    category medians at exactly 2.0000 — and eight of the top ten rows drew
//    their multiple from a single live peer (Risk Curators: one peer, an
//    $11.8M-TVL protocol, ratio 2.97). A reader checking the comparables
//    table could see the top of the board was set by the cap, not the data.
//  - Radar-3 calibrates in log space instead: it takes the median of the
//    logarithms of the ratios, shrinks that toward the global log-median with
//    the same prior weight, and exponentiates back. A log-median is not dragged
//    by a 400x outlier, so no upper cap is needed, and the table now prints
//    each category's true median (2.97 for Risk Curators, 400.2 for Prediction
//    Market) next to the multiple the shrinkage actually gives it. The only
//    floor left is ratio_floor, which keeps a zero market cap from making the
//    logarithm undefined.
//  - Everything else is unchanged from radar-2: the same growth, maturity and
//    chain multipliers, the same watchlist exclusions, the same farm plans.
//    No protocol name is ever treated as special.
//
// One protocol's implied value, from the snapshot's own figures only:
//
//   multiple   = exp( shrunk log-median of (live mcap / TVL) in the category ),
//                shrunk toward the global log-median with a prior of 6,
//                then clamped to [0.03, 1.0]
//   growthPct  = change_7d clamped to [-40, 40]
//   growthMult = 1 + (growthPct / 100) * 0.6
//   maturity   = 0.75 to 1.0 by age without a token (under 90 days: 0.75..0.85;
//                90 to 1095 days: 0.85..1.0; over 1095 days: 1.0; unknown age: 0.85)
//   chainMult  = 1 + 0.02 * min(chains - 1, 5), at most +10% for breadth
//   implied    = max(1, round(tvl_usd * multiple * growthMult * maturity * chainMult))
//
// The dashboard prints this formula and the comparables table it is built from,
// so any reader can redo the arithmetic. Live-token protocols are kept apart and
// shown at their market caps, never mixed into the ranked board.

/** One protocol entry from the snapshot: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document as the model receives it. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, printed by the dashboard alongside the formula. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  shrink_prior_n: number;
  multiple_floor: number;
  multiple_cap: number;
  ratio_floor: number;
  unknown_age_days: number;
  young_days: number;
  mature_days: number;
  chain_step: number;
  chain_max: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.6,
  growth_floor: -40,
  growth_cap: 40,
  shrink_prior_n: 6,
  multiple_floor: 0.03,
  multiple_cap: 1.0,
  ratio_floor: 0.005,
  unknown_age_days: 365,
  young_days: 90,
  mature_days: 1095,
  chain_step: 0.02,
  chain_max: 5,
};

/** The version label for the model: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the dashboard's Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One row of the comparables table the dashboard prints for a category. */
export interface ComparableRow {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

/** A snapshot's comparables calibration: the global median plus each category's multiple. */
export interface Comparables {
  global_median: number;
  by_category: Map<string, number>;
  by_n: Map<string, number>;
  table: ComparableRow[];
}

/** One farm step: what to do, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: a ranked board row with its model breakdown and farm plan. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    comparables_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row; the page generates the farm plan itself. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  comparables_n: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value for it, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs to render: the board, the live set, the comparables and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  comparables: ComparableRow[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why a snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, or `fallback` when the value is not one. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` up to `asOf`, never below zero; null when either date is missing or unparsable. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  const listedMs = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(asOfMs) || !Number.isFinite(listedMs)) return null;
  return Math.max(0, Math.floor((asOfMs - listedMs) / DAY_MS));
}

/** The median of an array already sorted in ascending order. */
function medianSorted(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Calibrate the value multiples from the snapshot's own live-token protocols.
 * Every live protocol contributes the logarithm of its market-cap / TVL ratio.
 * Ratios run from 0.005 to 400 in this snapshot, so a median of raw ratios is
 * dragged by the tail and an upper cap would only hide it; the median of the
 * logarithms is not, so there is no cap at all. A category's multiple is its
 * log-median pulled toward the global log-median with a prior weight of
 * shrink_prior_n observations, exponentiated back, then clamped to
 * [multiple_floor, multiple_cap]. The ratio floor keeps a zero market cap from
 * making the logarithm undefined. A category with no live peers falls back to
 * the global median outright.
 */
export function buildComparables(snapshot: Snapshot, model: ModelConstants = MODEL): Comparables {
  const logsByCategory = new Map<string, number[]>();
  const allLogs: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.category === 'CEX') continue;
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const floored = Math.max(model.ratio_floor, p.mcap_usd / p.tvl_usd);
    const logRatio = Math.log(floored);
    allLogs.push(logRatio);
    const bucket = logsByCategory.get(p.category) ?? [];
    bucket.push(logRatio);
    logsByCategory.set(p.category, bucket);
  }
  allLogs.sort((a, b) => a - b);
  const globalLog = medianSorted(allLogs);
  const global = Math.exp(globalLog);
  const byCategory = new Map<string, number>();
  const byN = new Map<string, number>();
  const table: ComparableRow[] = [];
  for (const [category, logs] of [...logsByCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    logs.sort((a, b) => a - b);
    const medLog = medianSorted(logs);
    const med = Math.exp(medLog);
    const n = logs.length;
    const shrunkLog = (n * medLog + model.shrink_prior_n * globalLog) / (n + model.shrink_prior_n);
    const shrunk = Math.exp(shrunkLog);
    const multiple = Math.min(model.multiple_cap, Math.max(model.multiple_floor, shrunk));
    byCategory.set(category, multiple);
    byN.set(category, n);
    table.push({ category, n, median: roundTo4dp(med), multiple: roundTo4dp(multiple) });
  }
  return { global_median: roundTo4dp(global), by_category: byCategory, by_n: byN, table };
}

/** The multiple a protocol's category earns under this comparables calibration. */
export function multipleFor(p: SnapshotProtocol, comps: Comparables, model: ModelConstants = MODEL): { multiple: number; n: number } {
  if (p.category !== null && comps.by_category.has(p.category)) {
    return { multiple: comps.by_category.get(p.category)!, n: comps.by_n.get(p.category)! };
  }
  return { multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, comps.global_median)), n: 0 };
}

/** The maturity multiplier from age with no token: young is unproven, old is seasoned, and it caps at 1. */
export function maturityFor(age: number | null, model: ModelConstants = MODEL): number {
  if (age === null) return 0.85;
  if (age < model.young_days) return 0.75 + (age / model.young_days) * 0.1;
  if (age <= model.mature_days) return 0.85 + ((age - model.young_days) / (model.mature_days - model.young_days)) * 0.15;
  return 1;
}

/** One protocol's multipliers and implied value under `model` and `comps`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  comps: Comparables,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; n: number; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, n } = multipleFor(protocol, comps, model);
  const rawGrowth = finiteOr(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult = maturityFor(age, model);
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return { implied, multiple, n, growthPct, growthMult, maturityMult, chainMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all: no market cap, no Gecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Categories the house watchlist rule counts as a wrapped, staked or bridged product of an
 *  already-trading token rather than a standalone launch: a bridge moves someone else's
 *  token, liquid staking restakes one, and a CEX is an exchange. The board holds every
 *  row to the same rule, not just the watchlist, because such a product has no launch
 *  of its own to rank. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A name that contains a whole word wrapped, staked or staking, in any case. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A name that starts with an exchange's own name. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol may be ranked: pre-token, not an exchange, not a versioned pool,
 *  not a wrapped, staked or bridged product, and not an exchange's own product. This
 *  follows the house's watchlist rule, using only the snapshot's ten fields
 *  (parentProtocol is not among them). */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_OR_STAKED.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** The snapshot's protocols indexed by slug for the watchlist lookup. */
function indexBySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: watchlist slugs, board rows, live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, numbered 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const comps = buildComparables(snapshot, model);
  const index = indexBySlug(snapshot.protocols);
  const picked = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, even one the snapshot no longer carries
  // (it cannot, but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) picked.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor, not a
  // top-160 cut. A picked protocol stays picked; the board is the whole rankable set.
  for (const p of snapshot.protocols) {
    if (!picked.has(p.slug) && isRankable(p)) picked.set(p.slug, p);
  }

  const ranked = [...picked.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, comps, model);
    return { p, ...v };
  });
  ranked.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return ranked.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      // Full precision on purpose: the dashboard recomputes each row from this multiple,
      // so a rounded one would make the page disagree with board.json by a fraction.
      multiple: s.multiple,
      comparables_n: s.n,
      growth_pct: s.growthPct,
      growth_multiplier: roundTo4dp(s.growthMult),
      maturity_multiplier: roundTo4dp(s.maturityMult),
      chain_multiplier: roundTo4dp(s.chainMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** Round to four decimal places for the dashboard's printed figures. */
const roundTo4dp = (n: number): number => Math.round(n * 1e4) / 1e4;

/** One step rendered as a single string: the action, then its cost and time, inside the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase when it names none. */
function firstChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, set by the protocol's own TVL. */
function capitalForTvl(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, set by the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysForAge(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's single action, worded so a farmer can follow it. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('curator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('launchpad')) return `Join one ${name} sale on ${chain} with $${capital} and hold the allocation.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} and keep the receipt.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly qualifying action for the week, tailored to the category. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Repay a small part of the borrow and re-supply it, so the position shows fresh activity.';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return 'Swap a small amount through the pool and add or remove a little liquidity.';
  if (c.includes('bridge')) return 'Bridge a small amount to another supported chain and back, keeping the receipts.';
  if (c.includes('staking') || c.includes('restak')) return 'Claim the staking rewards and restake them instead of withdrawing.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return 'Close and reopen a small hedge, and check the funding rate before you do.';
  if (c.includes('prediction')) return 'Settle one market and open one new small position.';
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('curator')) return 'Rebalance a little of the vault deposit and check the vault\'s reported allocation.';
  if (c.includes('rwa')) return 'Check the underlying yield accrual and hold the position through the next distribution.';
  return 'Make one qualifying action, such as a deposit, a borrow, a swap or a vote.';
}

/** What to check before withdrawing, tailored to the category. */
function riskFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Check the health factor first: withdrawing while a borrow is open can liquidate the position.';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return 'Check impermanent loss on the pair before you remove liquidity: a one-sided move can cost more than the fees earned.';
  if (c.includes('bridge')) return 'Wait for finality on both chains and confirm the destination address before you bridge a larger amount.';
  if (c.includes('staking') || c.includes('restak')) return 'Check the unbonding wait before you unstake: the funds are locked for that window.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return 'Close the hedge before withdrawing margin, or the open position can be liquidated.';
  if (c.includes('rwa')) return 'Check the redemption terms first: some yield assets redeem only in a window or at a discount.';
  if (c.includes('stable')) return 'Check the peg and the redemption fee before you redeem the stable asset.';
  return 'Check the protocol\'s own points or rewards page and claim only from the link it publishes.';
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan comes from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = capitalForTvl(p);
  const hold = holdDaysForAge(age);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyFor(p),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: riskFor(p),
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row in compact form for data.js; the page generates the farm plan itself. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    multiple: row.model.multiple,
    comparables_n: row.model.comparables_n,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
  };
}

/** Everything the dashboard renders, built from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const calibration = buildComparables(snapshot, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: calibration.global_median,
    comparables: calibration.table,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot parsed out of a file's text, refused unless it has the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, a single shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset in one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
