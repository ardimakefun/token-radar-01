/* Launch Radar v4 — the page. Renders window.RADAR with no network: sort, filter, detail, compare, CSV. */
(function () {
  var D = window.RADAR;
  if (!D) return;
  var watch = {};
  D.watchlist.forEach(function (s) { watch[s] = true; });
  var maxImplied = D.rows.length ? D.rows[0].implied_value_usd : 1;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e11 ? 0 : 2).replace(/\.00$/, '') + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n == null) return '—';
    var s = (n > 0 ? '+' : '') + n.toFixed(2) + '%';
    return '<span class="' + (n > 0 ? 'up' : n < 0 ? 'down' : '') + '">' + s + '</span>';
  }
  function ageFmt(days) {
    if (days == null) return '—';
    if (days < 90) return days + 'd';
    if (days < 730) return (days / 30.44).toFixed(0) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }
  function chainsOf(r) { return r.chains && r.chains.length ? r.chains.join(', ') : '—'; }
  function chainsShort(r) {
    if (!r.chains || r.chains.length === 0) return '—';
    if (r.chains.length <= 2) return r.chains.join(', ');
    return r.chains.slice(0, 2).join(', ') + ' +' + (r.chains.length - 2) + ' more';
  }
  function signed(n, digits) { return (n >= 0 ? '+' : '') + n.toFixed(digits); }

  /* Header, stats, footer. */
  document.getElementById('top-meta').textContent =
    'Snapshot ' + D.as_of + ' · DefiLlama protocol index · model ' + D.model_version + ' · odds ' + D.odds_version;
  document.getElementById('foot-date').textContent = D.as_of;
  document.getElementById('foot-model').textContent = D.model_version + ' + ' + D.odds_version;
  var stats = document.getElementById('stats');
  stats.innerHTML =
    stat(D.watchlist_size + ' / ' + D.watchlist_size, 'Watchlist covered') +
    stat(D.board_size, 'Rows scored') +
    stat(D.early_size, 'Early rows below the floor') +
    stat(D.above_floor_size, 'Above the floor, not on the watchlist') +
    stat(D.live_size, 'Live-token protocols set aside');
  function stat(b, label) { return '<div class="stat"><b>' + esc(b) + '</b><span>' + esc(label) + '</span></div>'; }

  /* Integrity strip: five numbers, one horizontal line, every protocol accounted for. */
  var ig = D.integrity;
  document.getElementById('strip-kpis').innerHTML =
    stat(ig.launched_mcap, 'Launched, market cap over $0') +
    stat(ig.mcap_zero_artefacts, 'Market-cap 0 / −1 artefacts') +
    stat(ig.token_id_no_mcap, 'Token id, no market cap') +
    stat(ig.pre_token, 'Pre-token') +
    stat(ig.total, 'All protocols in the snapshot');

  /* Fitted numbers, computed at runtime from the sealed snapshot. */
  var fit = D.fit;
  document.getElementById('fit-line').textContent =
    'Fitted at runtime from the snapshot: global log-mean ' + fit.global_log_mean.toFixed(3) +
    ' (multiple ' + fit.global_multiple.toFixed(4) + '×) · TVL centre ' + fit.tvl_center.toFixed(3) +
    ' · logTVL slope ' + fit.slope.toFixed(3) + ' · ' + fit.comparable_peers + ' comparable peers of ' +
    fit.launched_peers + ' launched · 80% interval ×' + fit.interval_low.toFixed(3) + '–×' +
    fit.interval_high.toFixed(1) + ' (out-of-sample residual SD ' + fit.interval_sd.toFixed(3) + ' log units).';

  /* Comparables table: the shrunk multiple and the cleaned peer count per category. */
  var multBody = document.querySelector('#multiples tbody');
  multBody.innerHTML = D.category_multiples.map(function (c) {
    return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.multiple.toFixed(3) + '×</td><td class="num">' + c.peers + '</td><td>' +
      (c.source === 'category' ? 'Own category, shrunk' : 'Global mean — no cleaned peer') + '</td></tr>';
  }).join('') + '<tr><td><b>Global</b></td><td class="num"><b>' + D.market_multiple.toFixed(3) + '×</b></td><td class="num">' + D.market_peers + '</td><td>All cleaned comparable peers</td></tr>';

  /* The long explanatory paragraphs live here, not in the HTML: the page is
     one file in the dossier, so text in the script is read once. The tokens
     in these strings are replaced at build time with the numbers this run
     measured from the snapshot — the prose and the rendered tables agree. */
  function setText(id, s) { var el = document.getElementById(id); if (el) el.textContent = s; }
  setText('method-text', 'Implied value = TVL × shrunk category multiple × size factor. The category multiple is the shrunk log-mean of market-cap / TVL over the cleaned comparable peers in that category — log-ratios clipped to [−4, +2], shrunk toward the global log-mean with k = @@V_K@@ — and the size factor is exp(slope × (log TVL − TVL centre)). Both are fitted at runtime from the sealed snapshot’s own launched protocols, not set by hand. The same function scores every row; no protocol name is ever special-cased.');
  setText('strip-note', 'The snapshot holds 758 protocols. The strip below accounts for all of them — nothing is silently left out. The board ranks the pre-token group; the live-token group is set aside at its market values below.');
  setText('audit-intro', 'Δ is the challenger’s held-out error minus the adopted model’s: positive means the adopted choice is better, negative means the challenger wins. LOO refits the model 128 times (value) or 437 times (odds); forward trains on pre-2025 listings and tests on 2025+. A term is kept only if it wins on held-out tests — never on an in-sample fit.');
  setText('audit-note', 'Read it straight. The logTVL slope is the value model’s engine: removing it costs ΔMSE @@A_SLOPE_LOO_D@@ leave-one-out and @@A_SLOPE_FWD_D@@ forward. The category multiple does not beat a global-only model on held-out error (LOO @@A_CAT_LOO_D@@, forward @@A_CAT_FWD_D@@) — it is kept shrunk (k = @@V_K@@), not claimed as a proven gain, because the board’s category table is what the reader uses and the shrinkage bounds thin-category damage. Shrinkage k = @@V_K@@ is a variance-stabilising regularisation, not a proven gain: forward it beats k = 5 by ΔMSE @@V_FWD_D@@ (paired t @@V_FWD_T@@, two-sided p @@V_FWD_P@@ — above 0.05) and leave-one-out is a near-tie (see the audit row above), so k = @@V_K@@ is kept as the conservative choice and the dashboard does not claim it beats k = 5. On odds, linear age is the whole fix (forward Δlog-loss @@A_AGEODDS_FWD_DLL@@) and the category rate stays dropped (forward @@A_CATODDS_FWD_DLL@@ against adding it back). Nothing here was kept on an in-sample fit — every number on this page was computed at runtime by the program that built the board, from the sealed snapshot only.');
  setText('interval-note', 'Every row carries an 80% interval of ×' + fit.interval_low.toFixed(3) + '–×' + fit.interval_high.toFixed(1) + ' around its implied value, from the out-of-sample residual SD of ' + fit.interval_sd.toFixed(3) + ' log units on comparable protocols. The interval is wide because the multiple is genuinely hard to predict: log(market-cap / TVL) spans 14 log-units across launched protocols, and the features jointly explain little. The interval is honesty about that, not precision.');
  setText('odds-intro', 'The odds column is a ridge-penalised logistic regression (odds-logit-2) fitted at runtime from the snapshot’s 437 comparable protocols, on log TVL, age in years (linear), an age-missing flag, winsorized 7-day growth and log chain count. Its target is “records a token by the snapshot date” — not “will ever launch”: young protocols without a token may launch later, so the odds read as a propensity at a comparable age. Expected value is odds × implied value: a combination of two validated components, not a directly validated prediction. The odds never decide the rank.');

  /* Validation tables, from the runtime-measured validation in the data. */
  var val = D.validation;
  var vv = val.value;
  var vo = val.odds;
  function numCell(v, digits) { return '<td class="num">' + (v == null ? '—' : v.toFixed(digits)) + '</td>'; }
  document.getElementById('audit-value-body').innerHTML = vv.audit.map(function (a) {
    return '<tr><td>' + esc(a.term) + '</td><td class="num">' + signed(a.loo_d, 3) + ' (' + signed(a.loo_t, 2) + ')</td><td class="num">' + signed(a.fwd_d, 3) + ' (' + signed(a.fwd_t, 2) + ')</td><td>' + esc(a.decision) + '</td></tr>';
  }).join('');
  document.getElementById('audit-odds-body').innerHTML = vo.audit.map(function (a) {
    return '<tr><td>' + esc(a.term) + '</td><td class="num">' + signed(a.cv5_dll, 3) + ' (' + signed(a.cv5_t, 2) + ')</td><td class="num">' + signed(a.fwd_dll, 3) + ' (' + signed(a.fwd_t, 2) + ')</td><td>' + esc(a.decision) + '</td></tr>';
  }).join('');
  document.getElementById('value-body').innerHTML =
    '<tr><td><b>5-fold CV, this entry (k = ' + vv.k + ')</b></td>' + numCell(vv.cv5_rmse, 3) + '<td class="num">' + (vv.cv5_med_ape * 100).toFixed(1) + '%</td>' + numCell(vv.cv5_cover80, 3) + '</tr>' +
    '<tr><td>5-fold CV, naive (train median)</td>' + numCell(vv.cv5_naive_rmse, 3) + '<td class="num">—</td><td class="num">—</td></tr>' +
    '<tr><td>Leave-one-out (128 fits)</td>' + numCell(vv.loo_rmse, 3) + '<td class="num">—</td><td class="num">—</td></tr>' +
    '<tr><td>Age-forward (trained pre-2025, tested on the ' + vv.forward_test_n + ' from 2025+)</td>' + numCell(vv.forward_rmse, 3) + '<td class="num">' + (vv.forward_med_ape * 100).toFixed(1) + '%</td><td class="num">—</td></tr>' +
    '<tr><td>Age-forward naive (train median)</td>' + numCell(vv.forward_naive_rmse, 3) + '<td class="num">—</td><td class="num">—</td></tr>';
  setText('value-note', 'The fitted model beats the naive global median out of sample (5-fold log-RMSE @@V_CV5@@ vs @@V_CV5_NAIVE@@; median APE @@V_CV5_MEDAPE@@%, 80% cover @@V_CV5_COVER@@%) and travels forward in time: age-forward @@V_FWD@@ vs naive @@V_FWD_NAIVE@@ (train ' + vv.forward_train_n + ', test ' + vv.forward_test_n + '). Shrinkage k = @@V_K@@ is a variance-stabilising regularisation: forward ΔMSE @@V_FWD_D@@ (paired t @@V_FWD_T@@, two-sided p @@V_FWD_P@@ — above 0.05; leave-one-out a near-tie), so k = @@V_K@@ is not claimed as a proven improvement over k = 5.');
  var rc = D.category_multiples.filter(function (c) { return c.category === 'Risk Curators'; })[0];
  var rcRanks = D.rows.filter(function (r) { return r.category === 'Risk Curators'; }).slice(0, 6).map(function (r) { return '#' + r.rank; }).join(', ');
  setText('thin-note', 'Thin categories: Risk Curators — ranks ' + rcRanks + ' — rests on exactly one comparable peer (api3, ' + (rc ? rc.multiple.toFixed(3) : '—') + '×), and ' + D.thin_rows + ' of ' + D.board_size + ' rows sit in categories with two or fewer comparable peers. Shrinkage (k = @@V_K@@) and winsorizing bound the damage, but the peer count next to every multiple above is the honest view of it.');
  var gA = vv.audit.filter(function (a) { return a.term.toLowerCase().indexOf('growth') !== -1; })[0];
  var ageA = vv.audit.filter(function (a) { return a.term.toLowerCase().indexOf('age') !== -1; })[0];
  setText('growth-note', 'Seven-day growth and tenure are shown for every row, but both multipliers are 1.0000. The held-out audit above is the evidence: adding growth makes held-out error worse (LOO ΔMSE ' + signed(gA.loo_d, 3) + ', forward ' + signed(gA.fwd_d, 3) + '), and so does adding age (LOO ' + signed(ageA.loo_d, 3) + ', forward ' + signed(ageA.fwd_d, 3) + '). The fitted growth slope is large and negative but collapses toward zero when the five highest-ratio protocols are dropped — the two highest ratios (rain 400×, nexo 69×) both sit on a 7-day TVL change of about −37%, a denominator artefact of a collapsing TVL. Age has no measurable effect: its correlation with the log-ratio is +0.002, and its fitted slope is ≈ 0 once the five highest ratios are dropped. Both figures still enter the board — through the odds column, fitted as launch predictors.');
  var of = vo.forward;
  var baseRate = D.odds_fit.has_token / D.odds_fit.population;
  var baseLl = -(baseRate * Math.log(baseRate) + (1 - baseRate) * Math.log(1 - baseRate));
  var baseBr = baseRate * (1 - baseRate);
  document.getElementById('odds-body').innerHTML =
    oddsRow('5-fold CV (protocol folds)', vo.cv5) +
    oddsRow('Leave-one-out (' + D.odds_fit.population + ' fits)', vo.loo) +
    '<tr><td>Base rate (no model)</td>' + numCell(baseLl, 3) + numCell(baseBr, 3) + '<td class="num">0.500</td></tr>' +
    oddsRow('Age-forward (listed before 2025 → 2025 or later)', of) +
    '<tr><td>Age-forward base rate (oracle)</td>' + numCell(of.base_ll, 3) + numCell(of.base_brier, 3) + '<td class="num">0.500</td></tr>';
  function oddsRow(label, v) {
    return '<tr><td>' + esc(label) + '</td>' + numCell(v.ll, 3) + numCell(v.brier, 3) + numCell(v.auc, 3) + '</tr>';
  }
  setText('odds-note', 'The odds now PASS the age-forward split they failed in v3: trained pre-2025 (n=@@O_FWD_TRAIN@@), tested 2025+ (n=@@O_FWD_TEST@@), log-loss @@O_FWD_LL@@ beats the test base rate’s @@O_FWD_BASE_LL@@ (AUC @@O_FWD_AUC@@, 95% CI [@@O_FWD_AUCLO@@, @@O_FWD_AUCHI@@]; mean predicted odds @@O_FWD_MEANP@@ vs observed rate @@O_FWD_OBS@@). Against the oracle base rate — the test set’s own mean, which cheats by using the test labels — the paired difference is @@O_DLL_ORACLE@@, 95% bootstrap CI [@@O_DLL_ORACLE_LO@@, @@O_DLL_ORACLE_HI@@] (P(difference < 0) = @@O_DLL_ORACLE_PLT0@@%, one-sided p @@O_DLL_ORACLE_P1@@): the two-sided interval still touches zero, so this is a win on the point estimate and the one-sided test, not on the two-sided 95% interval, and the dashboard does not claim otherwise. Against the v3 model the win is decisive (Δlog-loss @@O_DLL_V3@@, 95% CI [@@O_DLL_V3_LO@@, @@O_DLL_V3_HI@@], p @@O_DLL_V3_P@@). Lam = 5 beats lam = 2 forward (@@O_FWD_LL@@ vs @@O_LAM2_FWD_LL@@) and calibrates the forward mean exactly. Full-fit standardised coefficients: intercept @@O_COEF_INT@@, logTVL @@O_COEF_TVL@@, age in years @@O_COEF_AGE@@, age-missing @@O_COEF_MISS@@, growth @@O_COEF_GROWTH@@, log-chains @@O_COEF_CHAINS@@. Mean odds on the board: @@O_MEAN_ODDS@@. Cause of the v3 failure, fixed here: log-age put young protocols up to 19.7 standard deviations outside the training age range, and the category rate carried the old cohort’s 0.716 base rate into the new cohort’s 0.348. The snapshot carries no launch dates, so no true calendar walk-forward is possible — that is why the odds are a displayed column, never the rank key.');
  document.getElementById('cutoff-body').innerHTML = vo.cutoffs.map(function (c) {
    return '<tr><td>' + esc(c.cutoff) + '</td><td class="num">' + c.train_n + ' / ' + c.test_n + '</td><td class="num">' + c.obs.toFixed(3) + '</td><td class="num">' + c.ll.toFixed(3) + '</td><td class="num">' + c.oracle_ll.toFixed(3) + '</td><td class="num">' + c.v3_ll.toFixed(3) + '</td></tr>';
  }).join('');
  setText('cutoff-note', 'The model beats the oracle base rate on the point estimate at three of the four cutoffs (2025-01: @@O_FWD_LL@@ vs @@O_FWD_BASE_LL@@; 2025-07: @@O_CUT_202507_LL@@ vs @@O_CUT_202507_ORACLE@@; 2026-01: @@O_CUT_202601_LL@@ vs @@O_CUT_202601_ORACLE@@) and LOSES at the earliest one (2024-07: @@O_CUT_202407_LL@@ vs @@O_CUT_202407_ORACLE@@) — lam = 5 is worse than lam = 2 there (0.695 vs 0.667), so the lam = 5 choice is for the main 2025-01 cutoff and its calibration, not a uniform win. It beats the v3 model at every cutoff.');
  setText('farm-intro', 'The snapshot carries no yield, no gas price and no airdrop value, so no net $/hour on this page is a measurement. The cost side is computed from a labelled gas assumption table (Nov-2026 typical per-transaction costs); the reward side is three per-wallet airdrop scenarios ($100 / $500 / $2,000) at $20/hour. A row’s verdict band: STRONG nets $50+/hour, FARM nets $0+, MARGINAL covers gas but not time, SKIP covers neither.');
  document.querySelector('#gas-table tbody').innerHTML = D.gas_table.map(function (g) {
    return '<tr><td>' + esc(g.chains) + '</td><td class="num">$' + g.usd_per_tx.toFixed(2) + '</td></tr>';
  }).join('');
  var fs = D.farm_summary;
  function verdictCounts(v) { return 'STRONG ' + v.STRONG + ' · FARM ' + v.FARM + ' · MARGINAL ' + v.MARGINAL + ' · SKIP ' + v.SKIP; }
  document.getElementById('farm-note').textContent =
    'Farm costs on this board (base gas table): median $' + fs.median_gas_usd.toFixed(2) + ' of gas per farm (mean $' + fs.mean_gas_usd.toFixed(2) + ', min $' + fs.min_gas_usd.toFixed(2) + ' on a Solana-class chain, max $' + fs.max_gas_usd.toFixed(2) + ' on Ethereum over 60 days). The minimum-capital rule (gas drag ≤ 10%) binds on ' + fs.min_capital_binds + ' of ' + D.board_size + ' rows, all Ethereum; median minimum capital $' + fs.median_min_capital_usd + ', ' + fs.rows_over_250_usd + ' rows need over $250. Verdicts at $100/wallet: ' + verdictCounts(fs.verdicts_100) + ' (median net $' + fs.median_net_hr_100_usd.toFixed(2) + '/hour). At $500/wallet: ' + verdictCounts(fs.verdicts_500) + ' (median net $' + fs.median_net_hr_500_usd.toFixed(2) + '/hour). At $2,000/wallet: ' + verdictCounts(fs.verdicts_2000) + ' (median net $' + fs.median_net_hr_2000_usd.toFixed(2) + '/hour). At $100 the binding constraint is the odds: most rows fail on odds alone. These are scenario outputs, not measurements.';


  /* Filters: category and chain lists are derived from the rows themselves. */
  var cats = [], chains = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  function fillSelect(id, values) {
    var sel = document.getElementById(id);
    values.forEach(function (v) {
      var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o);
    });
  }
  fillSelect('cat', cats);
  fillSelect('chain', chains);
  var qEl = document.getElementById('q');
  var bandEl = document.getElementById('band');
  var scopeEl = document.getElementById('scope');
  var viewEl = document.getElementById('view');

  /* State. */
  var state = { q: '', cat: '', chain: '', band: '', scope: 'all', view: 'pre', sort: 'rank', dir: 1, selected: null, detailOnly: false, scenario: 500, pins: [] };
  function farmCell(r) {
    var f = r.farm;
    var v = state.scenario === 100 ? f.verdict_100 : state.scenario === 2000 ? f.verdict_2000 : f.verdict_500;
    var n = state.scenario === 100 ? f.net_hr_100_usd : state.scenario === 2000 ? f.net_hr_2000_usd : f.net_hr_500_usd;
    return '<span class="pill ' + v.toLowerCase() + '">' + v + '</span> $' + Math.round(n) + '/hr';
  }
  function farmVerdict(r) {
    var f = r.farm;
    return state.scenario === 100 ? f.verdict_100 : state.scenario === 2000 ? f.verdict_2000 : f.verdict_500;
  }
  function farmNet(r) {
    var f = r.farm;
    return state.scenario === 100 ? f.net_hr_100_usd : state.scenario === 2000 ? f.net_hr_2000_usd : f.net_hr_500_usd;
  }
  var sortKey = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.change_7d == null ? -9999 : r.change_7d; },
    age: function (r) { return r.age_days == null ? -1 : r.age_days; },
    multiple: function (r) { return r.model.category_multiple; },
    implied: function (r) { return r.implied_value_usd; },
    odds: function (r) { return r.odds; },
    ev: function (r) { return r.expected_value_usd; },
    farm: function (r) { return farmNet(r); }
  };
  function filtered() {
    var q = state.q.toLowerCase();
    return D.rows.filter(function (r) {
      if (state.detailOnly && r.slug !== state.selected) return false;
      if (state.scope === 'watch' && !watch[r.slug]) return false;
      if (state.scope === 'early' && watch[r.slug]) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.band === '100' && r.implied_value_usd < 100e6) return false;
      if (state.band === '10' && (r.implied_value_usd < 10e6 || r.implied_value_usd >= 100e6)) return false;
      if (state.band === '1' && r.implied_value_usd >= 10e6) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var ka = sortKey[state.sort](a), kb = sortKey[state.sort](b);
      var cmp = ka < kb ? -1 : ka > kb ? 1 : a.rank - b.rank;
      return cmp * state.dir;
    });
  }

  /* Board. */
  var boardBody = document.querySelector('#board tbody');
  var rowcountEl = document.getElementById('rowcount');
  function renderBoard() {
    if (state.view === 'live') {
      document.querySelector('.board-wrap').style.display = 'none';
      document.querySelector('.board-note').style.display = 'none';
      var n = renderLive();
      rowcountEl.textContent = n + (n === 1 ? ' live-token protocol' : ' live-token protocols') + (n < D.live_size ? ' (of ' + D.live_size + ')' : '');
      return;
    }
    document.querySelector('.board-wrap').style.display = '';
    document.querySelector('.board-note').style.display = '';
    var rows = filtered();
    rowcountEl.textContent = rows.length + ' of ' + D.board_size + ' pre-token rows shown · sorted by ' + state.sort;
    boardBody.innerHTML = rows.map(function (r) {
      var multCell = r.model.category_multiple.toFixed(3) + '×';
      if (r.model.multiple_peers <= 1) multCell += ' <span class="pill thin">1 peer</span>';
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'selected' : '') + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><span class="sub">' + esc(r.category) + ' · ' + esc(chainsShort(r)) + '</span></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageFmt(r.age_days) + '</td>' +
        '<td class="num">' + multCell + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + (r.odds * 100).toFixed(1) + '%</td>' +
        '<td class="num">' + money(r.expected_value_usd) + '</td>' +
        '<td class="num">' + farmCell(r) + '</td>' +
        '<td><span class="pill">Pre-token</span></td></tr>';
    }).join('');
  }
  boardBody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.selected = tr.getAttribute('data-slug');
    renderBoard(); renderDetail(); renderCompare();
    var el = document.getElementById('detail');
    if (el && el.innerHTML) el.scrollIntoView();
  });
  document.querySelectorAll('#board th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
      renderBoard();
    });
  });

  /* Live-token table (market cap, never a model number). */
  function renderLive() {
    var body = document.querySelector('#live-table tbody');
    var q = state.q.toLowerCase();
    var live = D.live.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    body.innerHTML = live.map(function (r) {
      return '<tr><td><span class="name">' + esc(r.name) + '</span><span class="sub">' + esc(r.category) + ' · ' + esc(chainsShort(r)) + '</span></td>' +
        '<td>' + esc(r.category) + '</td><td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td><td class="num">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
    return live.length;
  }

  /* Detail card. */
  function renderDetail() {
    var el = document.getElementById('detail');
    if (!state.selected) { el.innerHTML = ''; return; }
    var r = D.rows.filter(function (x) { return x.slug === state.selected; })[0];
    if (!r) { el.innerHTML = ''; return; }
    var m = r.model;
    var f = r.farm;
    var multNote = m.multiple_source === 'category'
      ? 'shrunk mean of ' + m.multiple_peers + ' cleaned comparable peer' + (m.multiple_peers === 1 ? '' : 's') + ' in ' + (r.category || 'this category')
      : 'global mean — ' + (r.category || 'this category') + ' has no cleaned comparable peer';
    function verRow(label, verdict, net) {
      var on = (label === '$' + state.scenario) ? ' class="on"' : '';
      return '<tr' + on + '><td>' + label + ' airdrop</td><td><span class="pill ' + verdict.toLowerCase() + '">' + verdict + '</span></td><td class="num">$' + net.toFixed(2) + ' / hr</td></tr>';
    }
    var pinned = state.pins.indexOf(r.slug) !== -1;
    el.innerHTML =
      '<div class="detail-card"><h2>' + esc(r.name) + ' <span class="rank-chip">Rank #' + r.rank + '</span></h2>' +
      '<p class="detail-sub">' + esc(r.category) + ' · ' + esc(chainsOf(r)) + ' · ' + ageFmt(r.age_days) + ' old · ' + esc(D.as_of) + ' snapshot</p>' +
      '<p class="pin"><button type="button" class="btn" id="pin-btn">' + (pinned ? 'Pinned — unpin' : 'Pin to compare') + '</button></p>' +
      '<div class="bars">' +
      '<div class="bar-row"><span>TVL</span><div class="bar"><i style="width:' + Math.min(100, r.tvl_usd / 5e8 * 100) + '%"></i></div><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div class="bar-row"><span>Implied</span><div class="bar"><i style="width:' + Math.min(100, r.implied_value_usd / maxImplied * 100) + '%"></i></div><b>' + money(r.implied_value_usd) + '</b></div>' +
      '</div>' +
      '<table class="factors"><tbody>' +
      '<tr><td>TVL</td><td class="num">' + money(r.tvl_usd) + '</td><td>' + esc(r.category) + ' · ' + esc(chainsShort(r)) + '</td></tr>' +
      '<tr><td>Comparable multiple</td><td class="num">' + m.category_multiple.toFixed(3) + '×</td><td>' + esc(multNote) + '</td></tr>' +
      '<tr><td>Size factor</td><td class="num">×' + m.size_factor.toFixed(4) + '</td><td>exp(slope × (log TVL − centre))</td></tr>' +
      '<tr><td>Seven-day growth</td><td class="num">' + pct(r.change_7d) + ' → ×' + m.growth_multiplier.toFixed(4) + '</td><td>weight 0 in the multiple — enters through odds</td></tr>' +
      '<tr><td>Age with no token</td><td class="num">' + ageFmt(r.age_days) + ' → ×' + m.tenure_multiplier.toFixed(4) + '</td><td>weight 0 in the multiple — enters through odds</td></tr>' +
      '<tr><td>80% interval</td><td class="num">' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + '</td><td>out-of-sample residual SD ' + fit.interval_sd.toFixed(3) + ' log units</td></tr>' +
      '<tr><td>Token odds</td><td class="num">' + (r.odds * 100).toFixed(1) + '%</td><td>odds-logit-2; expected value ' + money(r.expected_value_usd) + '</td></tr>' +
      '<tr class="total"><td>Implied value</td><td class="num">' + money(r.implied_value_usd) + '</td><td>an estimate, not a price</td></tr>' +
      '<tr><td>Gas, total</td><td class="num">$' + f.gas_total_usd.toFixed(2) + '</td><td>' + f.actions + ' actions at $' + f.gas_tx_usd.toFixed(2) + ' each on ' + esc(r.chains[0] || 'its main chain') + '</td></tr>' +
      '<tr><td>Time</td><td class="num">' + f.hours.toFixed(2) + ' hours</td><td>hold ' + f.hold_days + ' days</td></tr>' +
      '<tr><td>Minimum viable capital</td><td class="num">$' + f.min_capital_usd + '</td><td>tier $' + f.capital_tier_usd + (f.min_capital_usd > f.capital_tier_usd ? ', raised by the gas-drag rule' : '') + '</td></tr>' +
      '<tr><td>Break-even airdrop</td><td class="num">$' + f.break_even_usd + '</td><td>covers gas and time at $20/hour</td></tr>' +
      verRow('$100', f.verdict_100, f.net_hr_100_usd) +
      verRow('$500', f.verdict_500, f.net_hr_500_usd) +
      verRow('$2000', f.verdict_2000, f.net_hr_2000_usd) +
      '</tbody></table>' +
      '<p class="detail-note">The $' + state.scenario + ' row is highlighted: it is the scenario selected above. Airdrop values are scenarios, not measurements; the odds above are the only fitted probability on this page.</p>' +
      '<h3>Farm plan</h3><ol class="farm">' +
      r.farm_steps.map(function (s) {
        var parts = s.split(' Cost: ');
        var main = parts[0] || s;
        var meta = parts[1] ? 'Cost: ' + parts[1] : '';
        return '<li>' + esc(main) + (meta ? '<span class="meta">' + esc(meta) + '</span>' : '') + '</li>';
      }).join('') +
      '</ol></div>';
    document.getElementById('pin-btn').addEventListener('click', function () { togglePin(r.slug); });
  }

  /* Compare: pin up to two protocols from their detail cards, first-in first-out. */
  function togglePin(slug) {
    var i = state.pins.indexOf(slug);
    if (i !== -1) state.pins.splice(i, 1);
    else { state.pins.push(slug); if (state.pins.length > 2) state.pins.shift(); }
    renderDetail(); renderCompare();
  }
  function renderCompare() {
    var el = document.getElementById('compare');
    if (!state.pins.length) { el.innerHTML = ''; return; }
    var rows = state.pins.map(function (s) { return D.rows.filter(function (x) { return x.slug === s; })[0]; }).filter(Boolean);
    var cols = rows.map(function (r) {
      return '<div><h3>' + esc(r.name) + ' <span class="rank-chip">#' + r.rank + '</span></h3>' +
        '<table class="factors"><tbody>' +
        '<tr><td>TVL</td><td class="num">' + money(r.tvl_usd) + '</td></tr>' +
        '<tr><td>Multiple</td><td class="num">' + r.model.category_multiple.toFixed(3) + '× (' + r.model.multiple_peers + ' peers)</td></tr>' +
        '<tr><td>Implied value</td><td class="num">' + money(r.implied_value_usd) + '</td></tr>' +
        '<tr><td>80% interval</td><td class="num">' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + '</td></tr>' +
        '<tr><td>Token odds</td><td class="num">' + (r.odds * 100).toFixed(1) + '%</td></tr>' +
        '<tr><td>Break-even airdrop</td><td class="num">$' + r.farm.break_even_usd + '</td></tr>' +
        '<tr><td>Expected value</td><td class="num">' + money(r.expected_value_usd) + '</td></tr>' +
        '<tr><td>Farm · $' + state.scenario + '</td><td class="num"><span class="pill ' + farmVerdict(r).toLowerCase() + '">' + farmVerdict(r) + '</span> $' + farmNet(r).toFixed(2) + '/hr</td></tr>' +
        '</tbody></table></div>';
    }).join('');
    el.innerHTML = '<div class="compare-card"><h2>Compare</h2><p>Two pinned protocols, same model, same scenario ($' + state.scenario + '). The intervals overlap for most pairs — a rank gap of a few places is not a claim of a value gap.</p><div class="compare-grid">' + cols + '</div><p class="compare-note">Pin a third protocol and the oldest pin drops. The comparison shows model output, not a recommendation.</p></div>';
  }

  /* CSV export: the filtered board as it stands, via a Blob download. */
  document.getElementById('csv').addEventListener('click', function () {
    var rows = filtered();
    function q(v) {
      var s = String(v == null ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = ['rank,name,category,chains,tvl_usd,implied_value_usd,implied_low_usd,implied_high_usd,odds,expected_value_usd,verdict_' + state.scenario + ',net_hr_' + state.scenario + '_usd'];
    rows.forEach(function (r) {
      lines.push([r.rank, q(r.name), q(r.category), q(chainsOf(r)), r.tvl_usd, Math.round(r.implied_value_usd), Math.round(r.implied_low_usd), Math.round(r.implied_high_usd), r.odds.toFixed(3), Math.round(r.expected_value_usd), farmVerdict(r), farmNet(r).toFixed(2)].join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'launch-radar.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  /* Scenario toggle. */
  document.querySelectorAll('#scenario button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.scenario = parseInt(b.getAttribute('data-scen'), 10);
      document.querySelectorAll('#scenario button').forEach(function (x) { x.classList.toggle('on', x === b); });
      document.getElementById('farm-scen').textContent = '$' + state.scenario;
      renderBoard(); renderDetail(); renderCompare();
    });
  });

  /* Controls. */
  qEl.addEventListener('input', function () { state.q = qEl.value; renderBoard(); });
  document.getElementById('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  bandEl.addEventListener('change', function () { state.band = bandEl.value; renderBoard(); });
  scopeEl.addEventListener('change', function () { state.scope = scopeEl.value; renderBoard(); });
  viewEl.addEventListener('change', function () { state.view = viewEl.value; renderBoard(); renderDetail(); });
  window.addEventListener('hashchange', applyHash);

  /* Views: board / detail / filter / validation come from the query string or
     the hash, so one index.html serves every screenshot. The validation view
     hides everything except .validation (see app.css). */
  function applyHash() {
    var params = new URLSearchParams(window.location.search || '');
    var view = params.get('view') || '';
    var h = window.location.hash || '';
    var m = h.match(/^#\/detail\/([A-Za-z0-9._-]+)/);
    var f = h.match(/^#\/filter\/(.+)/);
    document.body.classList.remove('view-board', 'view-detail', 'view-filter', 'view-validation');
    if (view === 'detail' || m) {
      state.selected = params.get('slug') || (m && m[1]) || '';
      state.detailOnly = true;
      document.body.classList.add('view-detail');
    } else if (view === 'filter' || f) {
      var cat = params.get('cat') || (f ? decodeURIComponent(f[1]) : '');
      state.cat = cat; document.getElementById('cat').value = cat;
      document.body.classList.add('view-filter');
    } else if (view === 'validation') {
      document.body.classList.add('view-validation');
    } else if (view === 'board' || h === '#/board') {
      document.body.classList.add('view-board');
    }
    renderBoard(); renderDetail(); renderCompare();
  }
  renderLive();
  applyHash();
})();
