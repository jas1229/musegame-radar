// radar-6 dashboard: renders the board from data.js, recomputing every
// implied value and farm plan with the shared model in model.js, so the
// page and board.json cannot drift apart. No network: all data is local.
// Classic script: MODEL, META and ROWS come from data.js, the model
// functions from RadarModel (model.js), loaded before this file.
const RM = globalThis.RadarModel; // model.js globals live here; do not destructure (same scope)

// ROWS are compact arrays:
// [slug, name, category, chains, tvl, ageDays|null, change|null, implied, lo, hi, watchlist, rank]
function toRow(a) {
  return {
    slug: a[0], name: a[1], category: a[2], chains: a[3], tvl_usd: a[4],
    age_days: a[5], change_7d: a[6], implied_value_usd: a[7],
    implied_low_usd: a[8], implied_high_usd: a[9], watchlist: a[10] === 1, rank: a[11],
  };
}
const rows = ROWS.map(toRow);
const bySlug = new Map(rows.map((r) => [r.slug, r]));

/** Recompute a row's implied value from its snapshot figures (must equal board.json).
 *  Board rows record no token, so they have no symbol to group by and their
 *  family TVL is their own TVL: log(row.tvl_usd) is exactly log(family TVL). */
function impliedOf(row, model) {
  // age is carried as days; rebuild the feature directly to avoid date maths.
  const logAge = row.age_days === null ? model.med_log_age : Math.log1p(row.age_days);
  const chg = row.change_7d === null ? model.med_change : row.change_7d;
  const c = model.coef;
  const clipped = Math.max(-25, Math.min(50, chg));
  return Math.round(Math.exp(c[0] + c[1] * Math.log(row.tvl_usd) + c[2] * logAge + c[3] * (clipped / 10)));
}
function farmSteps(row) {
  return RM.farmStepsFor(row);
}
// Test hook: the screenshot script recomputes every row through these.
window.__radarTest = { data: { rows, model: MODEL }, impliedOf, farmSteps };

const $ = (id) => document.getElementById(id);
const fmtAge = (d) => (d === null ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd');
const fmtChg = (c) => {
  if (c === null) return '<span class="flat">n/a</span>';
  const cls = c > 0 ? 'up' : c < 0 ? 'down' : 'flat';
  return `<span class="${cls}">${c > 0 ? '+' : ''}${c.toFixed(1)}%</span>`;
};

function filtered() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('cat').value;
  const minTvl = Number($('minTvl').value);
  const wl = $('wl').checked;
  let out = rows.filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || r.slug.includes(q)) &&
    (!cat || r.category === cat) &&
    r.tvl_usd >= minTvl &&
    (!wl || r.watchlist));
  const sort = $('sort').value;
  const key = {
    value: (a, b) => b.implied_value_usd - a.implied_value_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    chg: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    name: (a, b) => a.name.localeCompare(b.name),
  }[sort];
  return out.sort(key);
}

function render() {
  const list = filtered();
  $('count').textContent = list.length + ' of ' + rows.length + ' protocols';
  $('rows').innerHTML = list.map((r) => `<tr data-slug="${r.slug}">
    <td>${r.rank}</td>
    <td><span class="name">${r.name}${r.watchlist ? '<span class="badge">WATCHLIST</span>' : ''}</span><br><span class="slug">${r.slug}</span></td>
    <td class="cat">${r.category || 'Unknown'}</td>
    <td class="num">${RM.money(r.tvl_usd)}</td>
    <td class="num">${fmtChg(r.change_7d)}</td>
    <td class="num">${fmtAge(r.age_days)}</td>
    <td class="num val">${RM.money(r.implied_value_usd)}<small>80% ${RM.money(r.implied_low_usd)} – ${RM.money(r.implied_high_usd)}</small></td>
  </tr>`).join('');
  document.querySelectorAll('#rows tr').forEach((tr) =>
    tr.addEventListener('click', () => openDetail(tr.dataset.slug)));
}

function openDetail(slug) {
  const r = bySlug.get(slug);
  if (!r) return;
  const dlg = $('detail');
  const steps = farmSteps(r);
  dlg.innerHTML = `<div class="d-head"><h2>${r.name}${r.watchlist ? '<span class="badge">WATCHLIST</span>' : ''}</h2>
    <div class="meta">${r.slug} · ${r.category || 'Unknown'} · rank #${r.rank} of ${rows.length} · records no token</div></div>
  <div class="d-grid">
    <div><b>Implied value</b>${RM.moneyFull(r.implied_value_usd)}</div>
    <div><b>80% interval</b>${RM.money(r.implied_low_usd)} – ${RM.money(r.implied_high_usd)}</div>
    <div><b>TVL</b>${RM.moneyFull(r.tvl_usd)}</div>
    <div><b>7-day TVL change</b>${r.change_7d === null ? 'not reported' : r.change_7d.toFixed(1) + '%'}</div>
    <div><b>Tracked for</b>${fmtAge(r.age_days)}</div>
    <div><b>Chains</b>${r.chains.join(', ')}</div>
  </div>
  <div class="d-body"><h3>How to farm it</h3><ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
  <p class="note">Implied value is this entry's own claim from the ridge model in model.js; it is not a prediction that a token will launch, or when. Farm steps are suggestions, not financial advice.</p></div>
  <button class="d-close" id="closeBtn">Close</button>`;
  $('closeBtn').addEventListener('click', () => dlg.close());
  dlg.showModal();
  history.replaceState(null, '', '#p=' + slug);
}

// --- init ---
(function init() {
  const cats = [...new Set(rows.map((r) => r.category || 'Unknown'))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' +
    cats.map((c) => `<option value="${c}">${c}</option>`).join('');
  const med = rows.map((r) => r.implied_value_usd).sort((a, b) => a - b);
  const medV = med[Math.floor(med.length / 2)];
  $('stats').innerHTML =
    `<div class="stat"><b>${rows.length}</b><span>protocols ranked</span></div>` +
    `<div class="stat"><b>${rows.filter((r) => r.watchlist).length} / 40</b><span>watchlist covered</span></div>` +
    `<div class="stat"><b>${RM.money(rows[0].implied_value_usd)}</b><span>top implied value · ${rows[0].name}</span></div>` +
    `<div class="stat"><b>${RM.money(medV)}</b><span>median implied value</span></div>` +
    `<div class="stat"><b>${META.as_of}</b><span>snapshot date</span></div>`;
  const c = MODEL.coef;
  const term = (v, name, first) => {
    const sign = v < 0 ? ' − ' : first ? '' : ' + ';
    return sign + Math.abs(v).toFixed(3) + (name ? '·' + name : '');
  };
  const formula = 'exp(' + term(c[0], '', true) + term(c[1], 'ln(family TVL)') +
    term(c[2], 'ln(1 + age in days)') + term(c[3], 'clip(7-day TVL change, −25, +50) / 10') + ')';
  $('method').innerHTML = `Implied value = ${formula} — a ridge regression (lambda = 10) fitted at run time on the snapshot's ${MODEL.n_train} protocols that already have a token (residual sd ${MODEL.residual_sd.toFixed(2)} in log terms), so the model re-fits from whatever snapshot it is given and never from a hardcoded list of names. Family TVL is the sum of TVL over every protocol sharing the token's symbol — one token's market cap belongs to its whole family of versions and sibling products, not to one version's TVL; a protocol with no token takes its own TVL, which is every row on this board. The board ranks only protocols that record no token and are not a wrapped, staked or bridged product or a centralised exchange, under the watchlist's own exclusion rule. Each value carries an 80% prediction interval: the honest range is wide, because token values vary enormously at the same TVL.`;
  ['q', 'cat', 'minTvl', 'wl', 'sort'].forEach((id) =>
    $(id).addEventListener('input', render));
  render();
  // Deep links: #p=<slug> opens the detail view; #category=<name> filters.
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('category')) {
    $('cat').value = hash.get('category');
    render();
  }
  if (hash.get('p')) openDetail(hash.get('p'));
})();
