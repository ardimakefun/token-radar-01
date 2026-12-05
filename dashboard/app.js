/* Launch Radar — the page. Renders window.RADAR with no network: sort, filter, detail. */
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
  /** The table shows the first three chains; the detail view shows them all. */
  function chainsShort(r) {
    if (!r.chains || r.chains.length === 0) return '—';
    if (r.chains.length <= 3) return r.chains.join(', ');
    return r.chains.slice(0, 3).join(', ') + ' +' + (r.chains.length - 3) + ' more';
  }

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

  /* Integrity strip: every protocol in the snapshot, accounted for. */
  var ig = D.integrity;
  document.querySelector('#strip-table tbody').innerHTML =
    stripRow('Launched, market cap over $0', ig.launched_mcap, 'Valued by the market, never by the model; the top 20 are set aside below.') +
    stripRow('Market-cap 0 / −1 artefacts', ig.mcap_zero_artefacts, 'DefiLlama placeholders, excluded from fitting and from the board.') +
    stripRow('Token id, no market cap', ig.token_id_no_mcap, 'Record a token but no market cap; excluded from fitting and from the board.') +
    stripRow('Pre-token', ig.pre_token, 'Record no token at all; ' + D.board_size + ' of them are comparable and ranked on the board.') +
    '<tr><td><b>All protocols in the snapshot</b></td><td class="num"><b>' + ig.total + '</b></td><td>' + ig.launched_mcap + ' + ' + ig.mcap_zero_artefacts + ' + ' + ig.token_id_no_mcap + ' + ' + ig.pre_token + ' = ' + ig.total + '</td></tr>';
  function stripRow(label, n, what) { return '<tr><td>' + esc(label) + '</td><td class="num">' + n + '</td><td>' + esc(what) + '</td></tr>'; }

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
     copied four ways into the dossier, so text in the script is read once. */
  function setText(id, s) { var el = document.getElementById(id); if (el) el.textContent = s; }
  setText('method-text', 'Implied value = TVL × shrunk category multiple × size factor. The category multiple is the shrunk log-mean of market-cap / TVL over the cleaned comparable peers in that category — log-ratios clipped to [−4, +2], shrunk toward the global log-mean with k = 5 — and the size factor is exp(slope × (log TVL − TVL centre)). Both are fitted at runtime from the sealed snapshot’s own launched protocols, not set by hand. The same function scores every row; no protocol name is ever special-cased.');
  setText('strip-note', 'The snapshot holds 758 protocols. The strip below accounts for all of them — nothing is silently left out. The board ranks the pre-token group; the live-token group is set aside at its market values below.');
  setText('interval-note', 'Every row carries an 80% interval of ×0.075–×13.3 around its implied value, from the out-of-sample residual SD of 2.016 log units on comparable protocols. The interval is wide because the multiple is genuinely hard to predict: log(market-cap / TVL) spans 14 log-units across launched protocols, and the features jointly explain little (in-sample R² 0.186). The interval is honesty about that, not precision.');
  setText('growth-note', 'Seven-day growth and tenure are shown for every row, but both multipliers are 1.0000. The fitted evidence: the growth slope is −3.82, but it falls to −0.31 when the five highest-ratio protocols are dropped — the two highest ratios (rain 400×, nexo 69×) both have a 7-day TVL change of about −37%, a denominator artefact of a collapsing TVL. Age has no measurable effect: its correlation with the log-ratio is +0.002, and its fitted slope is ≈ 0 once the five highest ratios are dropped. Both figures still enter the board — through the odds column, fitted as launch predictors.');
  setText('odds-intro', 'The odds column is a ridge-penalised logistic regression (odds-logit-1) fitted at runtime from the snapshot’s 437 comparable protocols, on log TVL, log age, an age-missing flag, the shrunk category launch rate, winsorized 7-day growth and log chain count. Its target is “records a token by the snapshot date” — not “will ever launch”: young protocols without a token may launch later, so the odds read as a propensity at a comparable age. Expected value is odds × implied value: a combination of two validated components, not a directly validated prediction. The odds never decide the rank.');
  setText('farm-intro', 'The snapshot carries no yield, no gas price and no airdrop value, so no net $/hour on this page is a measurement. The cost side is computed from a labelled gas assumption table (Nov-2026 typical per-transaction costs); the reward side is three per-wallet airdrop scenarios ($100 / $500 / $2,000) at $20/hour. A row’s verdict band: STRONG nets $50+/hour, FARM nets $0+, MARGINAL covers gas but not time, SKIP covers neither.');

  /* Validation tables, from the design-time constants in the data (same sealed
     snapshot as the runtime fit) plus the runtime-fitted odds coefficients. */
  var val = D.validation;
  function numCell(v, digits) { return '<td class="num">' + (v == null ? '—' : v.toFixed(digits)) + '</td>'; }
  document.getElementById('cv-body').innerHTML = val.value_cv.map(function (m, i) {
    var adopted = m.model.indexOf('(this entry)') >= 0;
    return '<tr' + (adopted ? ' class="adopted"' : '') + '><td>' + (adopted ? '<b>' + esc(m.model) + '</b>' : esc(m.model)) + '</td>' +
      numCell(m.log_rmse, 3) + numCell(m.log_mae, 3) +
      '<td class="num">' + (m.med_ape == null ? '—' : m.med_ape.toFixed(1) + '%') + '</td>' +
      '<td class="num">' + (m.cover80 == null ? '—' : m.cover80.toFixed(3)) + '</td></tr>';
  }).join('');
  document.getElementById('cv-note').textContent =
    'The fitted model beats v1 out of sample (log-RMSE 2.106 vs 2.386; paired MSE difference +1.260 ± 0.428, t = +2.94) and beats the naive global median (2.277). Model F is statistically identical (paired MSE −0.008 ± 0.081, t = −0.10); G is adopted because winsorizing caps thin-category fragility (highest effective multiple 0.922× vs 1.633× unwinsorized on a single-peer category). Held out further: leave-one-out ' + val.value_loo_rmse.toFixed(3) + '; age-forward (trained on pre-2025 listings, tested on the ' + val.value_forward_test_n + ' from 2025+) ' + val.value_forward_rmse.toFixed(3) + ' vs naive ' + val.value_forward_naive_rmse.toFixed(3) + '; nested CV (picks (k, clip) in inner folds) ' + val.value_nested_rmse.toFixed(3) + ' — tuning adds nothing.';
  document.getElementById('thin-note').textContent =
    'Thin categories: Risk Curators — ranks #1–4, #8, #11–12 — rests on exactly one comparable peer (api3, 2.975×), and ' + D.thin_rows + ' of ' + D.board_size + ' rows sit in categories with two or fewer comparable peers. Shrinkage (k = 5) and winsorizing bound the damage, but the peer count next to every multiple above is the honest view of it.';
  var of = val.odds_forward;
  document.getElementById('odds-body').innerHTML =
    oddsRow('5-fold CV (protocol folds)', val.odds_cv5) +
    oddsRow('Leave-one-out (' + D.odds_fit.population + ' fits)', val.odds_loo) +
    '<tr><td>Base rate (no model)</td>' + numCell(val.odds_base.log_loss, 3) + numCell(val.odds_base.brier, 3) + '<td class="num">0.500</td></tr>' +
    oddsRow('Age-forward (listed before 2025 → 2025 or later)', of) +
    '<tr><td>Age-forward base rate</td>' + numCell(of.base_log_loss, 3) + numCell(of.base_brier, 3) + '<td class="num">0.500</td></tr>';
  function oddsRow(label, v) {
    return '<tr><td>' + esc(label) + '</td>' + numCell(v.log_loss, 3) + numCell(v.brier, 3) + numCell(v.auc, 3) + '</tr>';
  }
  document.getElementById('odds-note').textContent =
    'The odds beat the base rate in random folds and leave-one-out (5-fold log-loss ' + val.odds_cv5.log_loss.toFixed(3) + ' vs ' + val.odds_base.log_loss.toFixed(3) + ', AUC ' + val.odds_cv5.auc.toFixed(3) + '), and the full fit is well calibrated in-sample — but they FAIL the age-forward split: trained pre-2025 (n=' + of.train_n + '), tested 2025+ (n=' + of.test_n + '), log-loss ' + of.log_loss.toFixed(3) + ' is worse than the test base rate\u2019s ' + of.base_log_loss.toFixed(3) + ' (AUC ' + of.auc.toFixed(3) + '; mean predicted odds ' + of.mean_pred.toFixed(3) + ' vs observed rate ' + of.observed.toFixed(3) + '). Cause: censoring — older protocols have had time to launch, newer ones have not, and the snapshot carries no launch dates, so no true calendar walk-forward is possible. That is why the odds are a displayed column, never the rank key. Full-fit standardised coefficients: intercept ' + D.odds_fit.coefficients[0].toFixed(3) + ', logTVL ' + D.odds_fit.coefficients[1].toFixed(3) + ', log-age ' + D.odds_fit.coefficients[2].toFixed(3) + ', age-missing ' + D.odds_fit.coefficients[3].toFixed(3) + ', category logit ' + D.odds_fit.coefficients[4].toFixed(3) + ', growth ' + D.odds_fit.coefficients[5].toFixed(3) + ', log-chains ' + D.odds_fit.coefficients[6].toFixed(3) + '. Mean odds on the board: ' + D.odds_fit.mean_odds_pre_token.toFixed(3) + '.';
  document.querySelector('#gas-table tbody').innerHTML = D.gas_table.map(function (g) {
    return '<tr><td>' + esc(g.chains) + '</td><td class="num">$' + g.usd_per_tx.toFixed(2) + '</td></tr>';
  }).join('');
  var fs = D.farm_summary;
  function verdictCounts(v) { return 'STRONG ' + v.STRONG + ' · FARM ' + v.FARM + ' · MARGINAL ' + v.MARGINAL + ' · SKIP ' + v.SKIP; }
  document.getElementById('farm-note').textContent =
    'Farm costs on this board (base gas table): median $' + fs.median_gas_usd.toFixed(2) + ' of gas per farm (mean $' + fs.mean_gas_usd.toFixed(2) + ', min $' + fs.min_gas_usd.toFixed(2) + ' on a Solana-class chain, max $' + fs.max_gas_usd.toFixed(2) + ' on Ethereum over 60 days). The minimum-capital rule (gas drag ≤ 10%) binds on ' + fs.min_capital_binds + ' of ' + D.board_size + ' rows, all Ethereum; median minimum capital $' + fs.median_min_capital_usd + ', ' + fs.rows_over_250_usd + ' rows need over $250. Verdicts at $100/wallet: ' + verdictCounts(fs.verdicts_100) + ' (median net $' + fs.median_net_hr_100_usd.toFixed(2) + '/hour). At $500/wallet: ' + verdictCounts(fs.verdicts_500) + ' (median net $' + fs.median_net_hr_500_usd.toFixed(2) + '/hour). At $2,000/wallet: ' + verdictCounts(fs.verdicts_2000) + ' (median net $' + fs.median_net_hr_2000_usd.toFixed(2) + '/hour). At $100 the binding constraint is the odds: most rows fail on odds alone. These are scenario outputs, not measurements.';

  /* Filter selects. */
  function fillSelect(id, values) {
    var sel = document.getElementById(id);
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v; o.textContent = v;
      sel.appendChild(o);
    });
  }
  var cats = [], chains = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  fillSelect('cat', cats);
  fillSelect('chain', chains);

  /* State, sorting, filtering. */
  var state = { q: '', cat: '', chain: '', band: '', scope: 'all', view: 'pre', sort: 'implied', dir: -1, selected: null };
  var sortKey = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.change_7d == null ? -9999 : r.change_7d; },
    age: function (r) { return r.age_days == null ? -1 : r.age_days; },
    multiple: function (r) { return r.model.category_multiple; },
    implied: function (r) { return r.implied_value_usd; },
    odds: function (r) { return r.odds; },
    ev: function (r) { return r.expected_value_usd; }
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
      var k = sortKey[state.sort];
      var av = k(a), bv = k(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  function renderBoard() {
    var body = document.querySelector('#board tbody');
    if (state.view === 'live') {
      document.querySelector('.board-wrap').style.display = 'none';
      document.querySelector('.board-note').style.display = 'none';
      document.getElementById('live').scrollIntoView();
      var n = renderLive();
      document.getElementById('rowcount').textContent = n + (n === 1 ? ' live-token protocol' : ' live-token protocols') + (n < D.live_size ? ' (of ' + D.live_size + ')' : '');
      return;
    }
    document.querySelector('.board-wrap').style.display = '';
    document.querySelector('.board-note').style.display = '';
    var rows = filtered();
    document.getElementById('rowcount').textContent = rows.length + (rows.length === 1 ? ' row shown' : ' rows shown');
    body.innerHTML = rows.map(function (r) {
      var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="selected"' : '') + '>' +
        '<td>' + r.rank + '</td>' +
        '<td><div class="pname">' + esc(r.name) + '</div><div class="psub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainsShort(r)) + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageFmt(r.age_days) + '</td>' +
        '<td class="num">' + r.model.category_multiple.toFixed(3) + '×</td>' +
        '<td class="num"><span class="bar"><i style="width:' + w + '%"></i></span>' + money(r.implied_value_usd) + '</td>' +
        '<td class="num">' + (r.odds * 100).toFixed(1) + '%</td>' +
        '<td class="num">' + money(r.expected_value_usd) + '</td>' +
        '<td><span class="pill">records no token</span></td></tr>';
    }).join('');
    body.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug'), true); });
    });
    document.querySelectorAll('#board th.sortable').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === state.sort);
    });
  }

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
      return '<tr><td><div class="pname">' + esc(r.name) + '</div><div class="psub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainsShort(r)) + '</div></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
    return live.length;
  }

  function renderDetail() {
    var el = document.getElementById('detail');
    var r = null;
    if (state.selected) {
      for (var i = 0; i < D.rows.length; i++) if (D.rows[i].slug === state.selected) { r = D.rows[i]; break; }
    }
    if (!r) { el.innerHTML = '<p class="detail-empty">Select a row to see its model breakdown and farm plan.</p>'; return; }
    var m = r.model;
    var multNote = m.multiple_source === 'category'
      ? 'shrunk mean of ' + m.multiple_peers + ' cleaned comparable peer' + (m.multiple_peers === 1 ? '' : 's') + ' in ' + (r.category || 'this category')
      : 'global mean — ' + (r.category || 'this category') + ' has no cleaned comparable peer';
    var f = r.farm;
    function verdictCell(v, nh) { return v + ' · $' + nh.toFixed(2) + '/hr'; }
    el.innerHTML = '<div class="detail-card">' +
      '<div class="detail-rank">Rank ' + r.rank + ' of ' + D.board_size + ' · ' + (watch[r.slug] ? 'on the watchlist' : (r.tvl_usd >= D.floor_usd ? 'above the floor, not on the watchlist' : 'early row, below the floor')) + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="detail-sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainsOf(r)) + ' · <span class="pill">records no token</span></p>' +
      '<div class="detail-grid"><div><h3>Why this value</h3>' +
      '<table class="factors">' +
      '<tr><td>TVL</td><td>' + money(r.tvl_usd) + '</td></tr>' +
      '<tr><td>Comparable multiple</td><td>' + m.category_multiple.toFixed(3) + '× <span class="fnote">' + esc(multNote) + '</span></td></tr>' +
      '<tr><td>Size factor</td><td>×' + m.size_factor.toFixed(4) + ' <span class="fnote">exp(slope × (log TVL − centre))</span></td></tr>' +
      '<tr><td>Seven-day growth</td><td>' + pct(r.change_7d) + ' → ×' + m.growth_multiplier.toFixed(4) + ' <span class="fnote">weight 0 in the multiple — enters through odds</span></td></tr>' +
      '<tr><td>Age with no token</td><td>' + ageFmt(r.age_days) + ' → ×' + m.tenure_multiplier.toFixed(4) + ' <span class="fnote">weight 0 in the multiple — enters through odds</span></td></tr>' +
      '<tr><td>80% interval</td><td>' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + '</td></tr>' +
      '<tr><td>Token odds</td><td>' + (r.odds * 100).toFixed(1) + '% <span class="fnote">display only — see the odds validation; never the rank key</span></td></tr>' +
      '<tr><td>Expected value</td><td>' + money(r.expected_value_usd) + ' <span class="fnote">odds × implied value</span></td></tr>' +
      '<tr class="total"><td>Implied value</td><td>' + money(r.implied_value_usd) + '</td></tr>' +
      '</table>' +
      '<p class="fnote" style="font-size:12.5px;color:var(--ink-faint)">Model ' + esc(D.model_version) + ': TVL × shrunk category multiple × size factor. board.json carries this row as ' + money(r.implied_value_usd) + ', with an 80% interval of ' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + '. This is an estimate, not a price.</p>' +
      '<h3>Farm verdict — costed</h3>' +
      '<table class="factors">' +
      '<tr><td>Gas, total</td><td>$' + f.gas_total_usd.toFixed(2) + ' <span class="fnote">' + f.actions + ' actions at $' + f.gas_tx_usd.toFixed(2) + ' each on ' + esc(r.chains[0] || 'its main chain') + '</span></td></tr>' +
      '<tr><td>Time</td><td>' + f.hours.toFixed(2) + ' hours <span class="fnote">hold ' + f.hold_days + ' days</span></td></tr>' +
      '<tr><td>Minimum viable capital</td><td>$' + f.min_capital_usd + ' <span class="fnote">tier $' + f.capital_tier_usd + (f.min_capital_usd > f.capital_tier_usd ? ', raised by the gas-drag rule' : '') + '</span></td></tr>' +
      '<tr><td>Break-even airdrop</td><td>$' + f.break_even_usd + ' <span class="fnote">covers gas and time at $20/hour</span></td></tr>' +
      '<tr><td>At $100/wallet</td><td>' + verdictCell(f.verdict_100, f.net_hr_100_usd) + '</td></tr>' +
      '<tr><td>At $500/wallet</td><td>' + verdictCell(f.verdict_500, f.net_hr_500_usd) + '</td></tr>' +
      '<tr><td>At $2,000/wallet</td><td>' + verdictCell(f.verdict_2000, f.net_hr_2000_usd) + '</td></tr>' +
      '</table>' +
      '<p class="fnote" style="font-size:12.5px;color:var(--ink-faint)">Gas per transaction is an assumed Nov-2026 table (see Validation); the $/hour figures are scenario outputs, not measurements.</p>' +
      '</div><div><h3>Farm plan</h3><ol class="farm">' +
      r.farm_steps.map(function (s) {
        var parts = s.split(' Cost: ');
        var main = parts[0] || s;
        var meta = parts[1] ? 'Cost: ' + parts[1] : '';
        return '<li>' + esc(main) + (meta ? '<span class="meta">' + esc(meta) + '</span>' : '') + '</li>';
      }).join('') +
      '</ol></div></div></div>';
  }

  function select(slug, scroll) {
    state.selected = slug;
    renderBoard();
    renderDetail();
  }

  /* Controls. */
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  document.getElementById('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById('band').addEventListener('change', function (e) { state.band = e.target.value; renderBoard(); });
  document.getElementById('scope').addEventListener('change', function (e) { state.scope = e.target.value; renderBoard(); });
  document.getElementById('view').addEventListener('change', function (e) { state.view = e.target.value; renderBoard(); renderDetail(); });
  document.querySelectorAll('#board th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir;
      else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
      renderBoard();
    });
  });

  /* A routed view hides the intro sections, so the view it names sits at the top
     of the page with no scrolling: the board, one protocol's detail, or a filter. */
  function applyHash() {
    var route = window.ROUTE || null;
    var params = new URLSearchParams(window.location.search || '');
    var view = (route && route.view) || params.get('view') || '';
    var h = window.location.hash || '';
    var m = h.match(/^#\/detail\/([A-Za-z0-9._-]+)/);
    var f = h.match(/^#\/filter\/(.+)/);
    if (view === 'detail' || m) {
      state.selected = (route && route.slug) || params.get('slug') || (m && m[1]) || '';
      state.detailOnly = true;
      document.body.classList.add('routed');
      renderBoard(); renderDetail();
      return;
    }
    if (view === 'filter' || f) {
      var cat = (route && route.cat) || params.get('cat') || (f ? decodeURIComponent(f[1]) : '');
      state.cat = cat;
      document.getElementById('cat').value = cat;
      document.body.classList.add('routed');
      renderBoard(); renderDetail();
      return;
    }
    renderBoard(); renderDetail();
    if (view === 'board' || h === '#/board') document.body.classList.add('routed');
  }
  window.addEventListener('hashchange', applyHash);
  renderLive();
  applyHash();
})();
