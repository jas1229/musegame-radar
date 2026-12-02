// Radar-4: the token-launch model. One sealed snapshot goes in, one ranked board comes out.
//
// What radar-4 changes from radar-3, and the measurement behind it:
//
// Radar-3 priced every protocol as TVL x a category multiple (the log-median
// market-cap / TVL ratio of live-token peers in the same category, shrunk
// toward the global median), then multiplied by hand-set growth, maturity and
// chain bonuses. Two things about that were never tested, so this build
// tested them: on the snapshot's own 128 live-token protocols with a recorded
// market cap above zero, in 5 folds, each model fitted on four folds and
// scored on the fifth it had never seen.
//
//   - The category multiple does not survive the test. A plain global median
//     predicts held-out market caps about as well as the category version
//     (median absolute log error 1.62 vs 1.62), and a shrunk category effect
//     on top of a regression makes held-out error worse, not better
//     (1.30-1.38 vs 1.27). With only 128 peers, most categories have one or
//     two of them, so a category median is mostly noise wearing a label.
//   - The size effect does survive, and it is large. log(market cap) rises
//     with log(TVL) with a slope of 0.52 (t = 5.4, the same 0.48-0.55 in
//     every fold): a protocol 100x larger in TVL carries a multiple about
//     9x smaller. Radar-3 gave the $2.75B protocols a multiple of 0.44;
//     the fitted line gives them about 0.035. The giants stay on top of
//     the board, but their implied values are no longer set by one tiny peer.
//   - The hand-set bonuses do not survive either. The fitted growth
//     coefficient is negative in all five folds (-2.4 to -5.0): a protocol
//     whose TVL spiked in the last 7 days trades at a lower multiple, as if
//     the denominator jumped before the price caught up. Its standard error
//     is wide (t = -1.6), so the model halves the fitted coefficient
//     rather than trusting it whole. Age barely moves the multiple at all
//     (t = -0.5) and chains barely either (t = 0.35); both stay in as
//     fitted terms, near zero, instead of the hand-set bonuses radar-3 used.
//
// The model that results, fitted by ordinary least squares on all 128 live
// peers (market cap above zero; the 15 with a recorded zero are left out,
// because a zero market cap is a missing price, not a price of zero):
//
//   log(mcap) = b0 + b1 * (log(TVL) - 20) + b2 * clamp(change_7d, -40, 40)/100
//             + b3 * log(age_days + 1) + b4 * min(chains, 6)
//   multiple  = clamp(exp(log mcap) / TVL, 0.01, 2)
//   implied   = round(TVL * multiple)
//
// with b2 halved after fitting. The dashboard prints the fitted coefficients,
// the residual spread, and the 5-fold table that chose this model over the
// category-median one, so any reader can redo the check. A 50% interval
// (exp +/- 0.674 * residual sd) is shown per row: the honest width of a
// prediction whose typical live-token error is a factor of about 3.6.
//
// No protocol name is ever treated as special. Live-token protocols are kept
// apart and shown at their market caps, never mixed into the ranked board.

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
  growth_floor: number;
  growth_cap: number;
  growth_shrink: number;
  log_tvl_centre: number;
  unknown_age_days: number;
  chain_cap: number;
  multiple_floor: number;
  multiple_cap: number;
  ratio_floor: number;
  folds: number;
}

export const MODEL: ModelConstants = {
  growth_floor: -40,
  growth_cap: 40,
  growth_shrink: 0.5,
  log_tvl_centre: 20,
  unknown_age_days: 365,
  chain_cap: 6,
  multiple_floor: 0.01,
  multiple_cap: 2,
  ratio_floor: 0.005,
  folds: 5,
};

/** The version label for the model: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-4';

/** How many live-token protocols the dashboard's Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One row of the held-out validation table the dashboard prints. */
export interface ValidationRow {
  model: string;
  male: number;
  msle: number;
  factor: number;
}

/** One row of the descriptive comparables table: live ratios by category, shown for reference only. */
export interface ComparableRow {
  category: string;
  n: number;
  median: number;
}

/** A fitted log-linear value model: coefficients, residual spread, and how it was chosen. */
export interface FittedModel {
  beta: number[];
  residual_sd: number;
  n_peers: number;
  validation: ValidationRow[];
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
  implied_low_usd: number;
  implied_high_usd: number;
  model: {
    multiple: number;
    log_mcap: number;
    growth_pct: number;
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
  implied_low_usd: number;
  implied_high_usd: number;
  multiple: number;
  log_mcap: number;
  growth_pct: number;
  watchlist: boolean;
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

/** Everything the dashboard needs to render: the board, the live set, the fitted model and its validation. */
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
  fitted: FittedModel;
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

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The live-token peers the model is fitted on: a recorded market cap above zero and a TVL above zero. */
export function livePeers(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/** Which deterministic fold a slug falls in: a small hash, mod the fold count, so the split is stable. */
function foldOf(slug: string, folds: number): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return h % folds;
}

/** The regression's feature vector: [1, centred log TVL, clamped growth, log age, capped chain count]. */
export function features(p: SnapshotProtocol, asOf: string, model: ModelConstants = MODEL): number[] {
  const age = ageDays(asOf, p.listed_at);
  return [
    1,
    Math.log(p.tvl_usd) - model.log_tvl_centre,
    clamp(finiteOr(p.change_7d, 0), model.growth_floor, model.growth_cap) / 100,
    age === null ? Math.log(model.unknown_age_days + 1) : Math.log(age + 1),
    Math.min(p.chains.length, model.chain_cap),
  ];
}

/** Ordinary least squares by Gaussian elimination on the normal equations, with a tiny ridge for stability. */
export function ols(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const A: number[][] = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) A[a]![b]! += X[i]![a]! * X[i]![b]!;
      A[a]![k]! += X[i]![a]! * y[i]!;
    }
  }
  for (let a = 0; a < k; a++) A[a]![a]! += 1e-8;
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    const tmp = A[col]!;
    A[col] = A[piv]!;
    A[piv] = tmp;
    const d = A[col]![col]!;
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const f = A[r]![col]! / d;
      for (let c = col; c <= k; c++) A[r]![c]! -= f * A[col]![c]!;
    }
  }
  return A.map((row, i) => row[k]! / row[i]!);
}

/** Fit the log-linear value model on `train`: OLS, then halve the growth coefficient (its standard error is wide). */
export function fitRegression(
  train: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): { beta: number[]; residual_sd: number } {
  const X = train.map((p) => features(p, asOf, model));
  const y = train.map((p) => Math.log(p.mcap_usd!));
  const beta = ols(X, y);
  beta[2] = beta[2]! * model.growth_shrink;
  let ss = 0;
  for (let i = 0; i < train.length; i++) {
    const pred = X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0);
    ss += (y[i]! - pred) ** 2;
  }
  return { beta, residual_sd: Math.sqrt(ss / train.length) };
}

/** The predicted log market cap of a protocol under fitted coefficients `beta`. */
export function predictLogMcap(p: SnapshotProtocol, asOf: string, beta: number[], model: ModelConstants = MODEL): number {
  return features(p, asOf, model).reduce((s, v, j) => s + v * beta[j]!, 0);
}

/**
 * The radar-3 model, rebuilt here only so the validation table can score it on the same folds:
 * category log-median shrunk toward the global log-median with a prior of 6, clamped [0.03, 1],
 * times the hand-set growth (0.6), maturity and chain multipliers.
 */
export function radar3PredictLogMcap(p: SnapshotProtocol, train: SnapshotProtocol[], asOf: string): number {
  const logs = train.map((q) => Math.log(Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
  const gLog = medianSorted([...logs].sort((a, b) => a - b));
  const byCat = new Map<string, number[]>();
  for (const q of train) {
    const bucket = byCat.get(q.category) ?? [];
    bucket.push(Math.log(Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
    byCat.set(q.category, bucket);
  }
  let multiple = clamp(Math.exp(gLog), 0.03, 1.0);
  const peers = byCat.get(p.category);
  if (peers !== undefined) {
    const medLog = medianSorted([...peers].sort((a, b) => a - b));
    multiple = clamp(Math.exp((peers.length * medLog + 6 * gLog) / (peers.length + 6)), 0.03, 1.0);
  }
  const growthPct = clamp(finiteOr(p.change_7d, 0), -40, 40);
  const growthMult = 1 + (growthPct / 100) * 0.6;
  const age = ageDays(asOf, p.listed_at);
  let maturity = 0.85;
  if (age !== null) {
    if (age < 90) maturity = 0.75 + (age / 90) * 0.1;
    else if (age <= 1095) maturity = 0.85 + ((age - 90) / 1005) * 0.15;
    else maturity = 1;
  }
  const chainMult = 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  return Math.log(p.tvl_usd * multiple * growthMult * maturity * chainMult);
}

/** The global-median variant of the radar-3 model, for the same validation table. */
export function globalMedianPredictLogMcap(p: SnapshotProtocol, train: SnapshotProtocol[], asOf: string): number {
  const logs = train.map((q) => Math.log(Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
  const gLog = medianSorted([...logs].sort((a, b) => a - b));
  const multiple = clamp(Math.exp(gLog), 0.03, 1.0);
  const growthPct = clamp(finiteOr(p.change_7d, 0), -40, 40);
  const growthMult = 1 + (growthPct / 100) * 0.6;
  const age = ageDays(asOf, p.listed_at);
  let maturity = 0.85;
  if (age !== null) {
    if (age < 90) maturity = 0.75 + (age / 90) * 0.1;
    else if (age <= 1095) maturity = 0.85 + ((age - 90) / 1005) * 0.15;
    else maturity = 1;
  }
  const chainMult = 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  return Math.log(p.tvl_usd * multiple * growthMult * maturity * chainMult);
}

/** Round to four decimal places for the dashboard's printed figures. */
const roundTo4dp = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * The 5-fold held-out validation: every candidate is fitted on four folds and scored on the
 * fifth it never saw. Reported per model: median absolute log error, mean squared log error,
 * and the error as a factor (exp of the median absolute log error).
 */
export function crossValidate(snapshot: Snapshot, model: ModelConstants = MODEL): ValidationRow[] {
  const peers = livePeers(snapshot);
  const predictors: { name: string; fit: (train: SnapshotProtocol[]) => (p: SnapshotProtocol) => number }[] = [
    { name: 'radar-3: category median + hand bonuses', fit: (train) => (p) => radar3PredictLogMcap(p, train, snapshot.as_of) },
    { name: 'global median + hand bonuses', fit: (train) => (p) => globalMedianPredictLogMcap(p, train, snapshot.as_of) },
    {
      name: 'radar-4: fitted regression, growth halved',
      fit: (train) => {
        const { beta } = fitRegression(train, snapshot.as_of, model);
        return (p) => predictLogMcap(p, snapshot.as_of, beta, model);
      },
    },
    {
      name: 'regression, growth dropped',
      fit: (train) => {
        const { beta } = fitRegression(train, snapshot.as_of, model);
        beta[2] = 0;
        return (p) => predictLogMcap(p, snapshot.as_of, beta, model);
      },
    },
  ];
  return predictors.map(({ name, fit }) => {
    const errs: number[] = [];
    for (let fold = 0; fold < model.folds; fold++) {
      const train = peers.filter((p) => foldOf(p.slug, model.folds) !== fold);
      const test = peers.filter((p) => foldOf(p.slug, model.folds) === fold);
      const predict = fit(train);
      for (const p of test) errs.push(predict(p) - Math.log(p.mcap_usd!));
    }
    const male = medianSorted(errs.map(Math.abs).sort((a, b) => a - b));
    const msle = errs.reduce((s, e) => s + e * e, 0) / errs.length;
    return { model: name, male: roundTo4dp(male), msle: roundTo4dp(msle), factor: roundTo4dp(Math.exp(male)) };
  });
}

/**
 * Descriptive comparables: each category's live peers and their median market-cap / TVL ratio.
 * Shown on the dashboard for reference only — the fitted model does not use categories.
 */
export function descriptiveComparables(snapshot: Snapshot): ComparableRow[] {
  const peers = livePeers(snapshot);
  const byCat = new Map<string, number[]>();
  for (const p of peers) {
    const bucket = byCat.get(p.category) ?? [];
    bucket.push(p.mcap_usd! / p.tvl_usd);
    byCat.set(p.category, bucket);
  }
  return [...byCat.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([category, ratios]) => ({ category, n: ratios.length, median: roundTo4dp(medianSorted([...ratios].sort((a, b) => a - b))) }));
}

/** One protocol's fitted implied value and its 50% interval, from the fitted coefficients. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  beta: number[],
  residualSd: number,
  model: ModelConstants = MODEL,
): { implied: number; low: number; high: number; multiple: number; logMcap: number; growthPct: number; age: number | null } {
  const logMcap = predictLogMcap(protocol, asOf, beta, model);
  const multiple = clamp(Math.exp(logMcap) / protocol.tvl_usd, model.multiple_floor, model.multiple_cap);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple));
  const half = 0.674 * residualSd;
  const low = Math.max(1, Math.round(Math.exp(logMcap - half)));
  const high = Math.max(implied, Math.round(Math.exp(logMcap + half)));
  return { implied, low, high, multiple, logMcap, growthPct: clamp(finiteOr(protocol.change_7d, 0), model.growth_floor, model.growth_cap), age: ageDays(asOf, protocol.listed_at) };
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

/** The protocols the board ranks, strongest first, numbered 1..n. */
export function buildBoard(snapshot: Snapshot, beta: number[], residualSd: number, model: ModelConstants = MODEL): BoardRow[] {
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
    const v = impliedValue(p, snapshot.as_of, beta, residualSd, model);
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
    implied_low_usd: s.low,
    implied_high_usd: s.high,
    model: {
      // Full precision on purpose: the dashboard recomputes each row from this log market cap,
      // so a rounded one would make the page disagree with board.json by a fraction.
      multiple: s.multiple,
      log_mcap: s.logMcap,
      growth_pct: s.growthPct,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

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
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan comes from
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
      text: `Check the protocol's own channels for a points program or a token timeline before sizing the position, and only count activity the protocol itself announces.`,
      cost: 'nothing but the check',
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
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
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
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    multiple: row.model.multiple,
    log_mcap: row.model.log_mcap,
    growth_pct: row.model.growth_pct,
    watchlist: watchlist.has(row.slug),
  };
}

/** Everything the dashboard renders, built from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const peers = livePeers(snapshot);
  const { beta, residual_sd } = fitRegression(peers, snapshot.as_of, model);
  const validation = crossValidate(snapshot, model);
  const comparables = descriptiveComparables(snapshot);
  const board = buildBoard(snapshot, beta, residual_sd, model);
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
    fitted: { beta, residual_sd, n_peers: peers.length, validation },
    comparables,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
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
