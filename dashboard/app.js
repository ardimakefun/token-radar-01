(function () {
'use strict';
const DATA = window.__RADAR_DATA__, MODEL = window.RadarModel, app = document.getElementById('app');
if (!DATA || !MODEL) { app.textContent = 'Missing radar data or model.'; return; }

const state = {
tab: 'radar', search: '', cohort: 'all', category: 'all', chain: 'all', verdict: 'all',
sort: 'implied', sortDir: 'desc', cap: 10000, liveBucket: 'all', quarBucket: 'all',
page: 1, perPage: 9, detail: null, beta: DATA.val_model.beta_tvl, ebScale: 1.0, growthWeight: 0.0,
};

const el = (tag, attrs, children) => {
const n = document.createElement(tag);
if (attrs) Object.keys(attrs).forEach((k) => {
const v = attrs[k];
if (v === null || v === undefined) return;
if (k === 'text') n.textContent = v;
else if (k === 'class') n.className = v;
else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
else n.setAttribute(k, String(v));
});
if (children) (Array.isArray(children) ? children : [children]).forEach((c) => { if (c !== null && c !== undefined) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
return n;
};
const opt = (v, t, cur) => el('option', { value: v, text: t, selected: cur === v ? '' : null });
const td = (t, c) => el('td', { class: c || null, text: t });
const sel = (items, cur, fn) => el('select', { onchange: (e) => fn(e.target.value) }, items.map((it) => opt(it[0], it[1], cur)));
const kv = (l, v, c) => el('div', { class: 'kv' }, [el('span', { text: l }), el('b', { class: c || '', text: v })]);
const th = (t, r, k) => {
if (!k) return el('th', { class: r ? 'r' : null, text: t });
const arrow = state.sort === k ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
return el('th', { class: `${r ? 'r ' : ''}sort-th`, text: t + arrow, onclick: () => { state.sortDir = state.sort === k ? (state.sortDir === 'desc' ? 'asc' : 'desc') : 'desc'; state.sort = k; state.page = 1; writeHash(); render(); } });
};
const fmtUsd = (v) => { if (v === null || v === undefined) return '-'; const a = Math.abs(v), s = v < 0 ? '-' : ''; return a >= 1e9 ? `${s}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${s}$${(a / 1e3).toFixed(1)}K` : `${s}$${Math.round(a)}`; };
const fmtPct = (v) => (v === null || v === undefined ? '-' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);
const fmtAge = (d) => (d === null || d === undefined ? 'Unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);

const readHash = () => {
const h = (location.hash || '').replace(/^#/, '');
if (!h) return;
const keys = { tab: 'tab', cohort: 'cohort', cat: 'category', chain: 'chain', verdict: 'verdict', sort: 'sort', dir: 'sortDir', q: 'search', lb: 'liveBucket', qb: 'quarBucket', detail: 'detail' };
h.split('&').forEach((pair) => {
const i = pair.indexOf('='); if (i < 0) return;
const k = decodeURIComponent(pair.slice(0, i)), v = decodeURIComponent(pair.slice(i + 1));
if (k === 'cap' && Number(v) > 0) state.cap = Number(v);
else if (k === 'tab' && !['radar', 'live', 'quarantined', 'audit'].includes(v)) return;
else if (k === 'dir' && v !== 'asc' && v !== 'desc') return;
else if (keys[k]) state[keys[k]] = v;
});
};
const writeHash = () => {
const p = [['tab', 'radar'], ['cohort', 'all'], ['category', 'all', 'cat'], ['chain', 'all'], ['verdict', 'all'], ['sort', 'implied'], ['sortDir', 'desc', 'dir'], ['search', '', 'q'], ['cap', 10000], ['detail', null]]
.filter((m) => state[m[0]] !== m[1] && state[m[0]] !== undefined && state[m[0]] !== null)
.map((m) => `${m[2] || m[0]}=${encodeURIComponent(state[m[0]])}`);
const next = p.length ? `#${p.join('&')}` : '';
if (location.hash !== next) history.replaceState(null, '', next || '#');
};

const computedRows = () => {
if (Math.abs(state.beta - DATA.val_model.beta_tvl) < 1e-6 && Math.abs(state.ebScale - 1) < 1e-6 && Math.abs(state.growthWeight) < 1e-6 && state.cap === 10000) return DATA.rows;
const ov = { beta: state.beta, ebScale: state.ebScale, growthWeight: state.growthWeight };
const list = DATA.rows.map((r) => { const sc = MODEL.scoreProtocol(r, DATA.val_model, DATA.odds_model, ov), stub = { ...r, ...sc }; return { ...stub, econ: MODEL.estimateFarmEconomics(stub, state.cap) }; })
.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
list.forEach((r, idx) => { r.rank = idx + 1; });
return list;
};

const headerView = () => el('header', { class: 'topbar' }, [
el('div', { class: 'brand' }, [
el('h1', null, ['PRE-TOKEN LAUNCH RADAR ', el('span', { class: 'tag-v', text: DATA.model_version })]),
el('p', { class: 'brand-sub', text: `Snapshot ${DATA.as_of} · ${DATA.counts.total} protocols · 0 hardcoded names · offline deterministic` }),
]),
el('div', { class: 'top-right' }, [
el('div', { class: 'proof-pill' }, ['Val RMSE ', el('b', { text: String(DATA.val_model.cv_rmse) }), ` vs ${DATA.val_model.starter_baseline.rmse} starter · Odds AUC `, el('b', { text: String(DATA.odds_model.cv_auc) })]),
el('div', { class: 'cap-switch' }, [2500, 10000, 50000].map((c) => el('button', { type: 'button', class: state.cap === c ? 'active' : '', text: `$${c / 1000}k wallet`, onclick: () => { state.cap = c; writeHash(); render(); } }))),
]),
]);

const integrityStrip = () => {
const c = DATA.counts, pct = (n, d = c.total) => `${((n / d) * 100).toFixed(1)}%`;
const card = (lbl, val, pctTxt, sub, cls, fn) => el('button', { type: 'button', class: 'kpi-card', onclick: fn }, [
el('div', { class: 'k-lbl' }, [el('span', { text: lbl }), el('span', { class: cls, text: pctTxt })]),
el('div', { class: 'k-val', text: String(val) }), el('div', { class: 'k-sub', text: sub }),
]);
return el('section', { class: 'integrity' }, [
el('div', { class: 'int-head' }, [
el('span', { class: 'int-title', text: '758-Protocol Universe Integrity Reconciliation' }),
el('span', { class: 'p-sub num', text: `${c.watchlist} + ${c.early} + ${c.live_total} + ${c.quarantined} = ${c.total} verified` }),
]),
el('div', { class: 'int-bar' }, [
el('div', { class: 'seg-wl', style: `width:${pct(c.watchlist)}` }), el('div', { class: 'seg-early', style: `width:${pct(c.early)}` }),
el('div', { class: 'seg-live', style: `width:${pct(c.live_total)}` }), el('div', { class: 'seg-quar', style: `width:${pct(c.quarantined)}` }),
]),
el('div', { class: 'int-grid' }, [
card('Watchlist >=$50M', c.watchlist, `${pct(c.watchlist)} univ`, '100% floor covered', 'pos', () => { Object.assign(state, { tab: 'radar', cohort: 'watchlist', page: 1 }); writeHash(); render(); }),
card('Early Radar <$50M', c.early, `${pct(c.early)} univ`, 'Clean pre-token <$50M', '', () => { Object.assign(state, { tab: 'radar', cohort: 'early', page: 1 }); writeHash(); render(); }),
card('Live Comps', c.live_total, `${pct(c.live_total)} univ`, `${c.live_clean} clean peers`, '', () => { Object.assign(state, { tab: 'live', page: 1 }); writeHash(); render(); }),
card('Quarantined', c.quarantined, `${pct(c.quarantined)} univ`, `${c.quar_parent} parent + ${c.quar_explicit} rule`, 'neg', () => { Object.assign(state, { tab: 'quarantined', page: 1 }); writeHash(); render(); }),
card('FARM Verdicts', c.verdicts.FARM, `${pct(c.verdicts.FARM, c.ranked)} board`, `${c.verdicts.WATCH} watch · ${c.verdicts.SKIP} skip`, 'pos', () => { Object.assign(state, { tab: 'radar', verdict: 'FARM', sort: 'net_hr', sortDir: 'desc', page: 1 }); writeHash(); render(); }),
]),
]);
};

const tabsBar = () => el('div', { class: 'tabs-row' }, [
el('div', { class: 'tabs' }, [['radar', 'Pre-Token Radar', DATA.counts.ranked], ['live', 'Live Comps', DATA.counts.live_total], ['quarantined', 'Quarantined', DATA.counts.quarantined], ['audit', 'Model Audit & Sandbox', '2x CV']].map((t) =>
el('button', { type: 'button', class: `tab-btn${state.tab === t[0] ? ' active' : ''}`, onclick: () => { state.tab = t[0]; state.page = 1; writeHash(); render(); } }, [t[1], el('span', { class: 'cnt', text: String(t[2]) })])
)),
el('span', { class: 'p-sub', text: 'Click headers to sort ▲/▼ · click row for decomposition, 3 comps, and 8 farm steps' }),
]);

const pagerBar = (total, tp) => el('div', { class: 'pager' }, [
el('span', { text: `Page ${state.page} of ${tp} (${total} rows)` }),
el('div', { style: 'display:flex;gap:6px' }, [
el('button', { type: 'button', text: 'Prev', disabled: state.page <= 1 ? '' : null, onclick: () => { state.page--; render(); } }),
el('button', { type: 'button', text: 'Next', disabled: state.page >= tp ? '' : null, onclick: () => { state.page++; render(); } }),
]),
]);

const gateFooter = () => el('div', { class: 'gate-footer' }, [
el('span', null, ['Value Gate: ', el('b', { text: `log(TVL) beta=${DATA.val_model.beta_tvl.toFixed(3)} + 6-Macro Hier EB` }), ` (CV5 ${DATA.val_model.cv_rmse}, Size5 ${DATA.val_model.size_rmse} vs ${DATA.val_model.starter_baseline.rmse} starter)`]),
el('span', null, ['Odds Gate: ', el('b', { text: 'log(age) + Hier Sector EB' }), ` (CV5 LL ${DATA.odds_model.cv_ll}, Size LL ${DATA.odds_model.size_ll}, AUC ${DATA.odds_model.cv_auc})`]),
]);

const renderRadarTab = (rows) => {
const cats = Array.from(new Set(rows.map((r) => r.category || 'Other'))).sort();
const chSet = {}; rows.forEach((r) => r.chains.forEach((c) => { chSet[c] = 1; }));
const chains = Object.keys(chSet).sort(), q = state.search.trim().toLowerCase();
const metric = (r) => (state.sort === 'ev' ? r.expected_value_usd : state.sort === 'net_hr' ? r.econ.net_per_hr : state.sort === 'tvl' ? r.tvl_usd : state.sort === 'g7' ? (r.change_7d === null ? -99999 : r.change_7d) : state.sort === 'odds' ? r.token_odds : state.sort === 'age' ? (r.age_days || 0) : r.implied_value_usd);

const filtered = rows.filter((r) => (state.cohort === 'all' || r.cohort === state.cohort) && (state.category === 'all' || (r.category || 'Other') === state.category) && (state.chain === 'all' || r.chains.includes(state.chain)) && (state.verdict === 'all' || r.econ.verdict === state.verdict) && (!q || `${r.name} ${r.slug} ${r.category || ''}`.toLowerCase().includes(q)))
.sort((a, b) => { const d = metric(b) - metric(a); return (state.sortDir === 'asc' ? -d : d) || a.rank - b.rank; });

const controls = el('div', { class: 'controls' }, [
el('input', { type: 'search', placeholder: 'Search protocol or sector...', value: state.search, oninput: (e) => { state.search = e.target.value; state.page = 1; writeHash(); render(); } }),
sel([['all', 'All cohorts (178)'], ['watchlist', 'Watchlist >=$50M (40)'], ['early', 'Early Radar <$50M (138)']], state.cohort, (v) => { state.cohort = v; state.page = 1; writeHash(); render(); }),
sel([['all', 'All categories'], ...cats.map((c) => [c, c])], state.category, (v) => { state.category = v; state.page = 1; writeHash(); render(); }),
sel([['all', 'All chains'], ...chains.map((c) => [c, c])], state.chain, (v) => { state.chain = v; state.page = 1; writeHash(); render(); }),
sel([['all', 'All verdicts'], ['FARM', 'FARM'], ['WATCH', 'WATCH'], ['SKIP', 'SKIP']], state.verdict, (v) => { state.verdict = v; state.page = 1; writeHash(); render(); }),
sel([['implied', 'Sort: Implied Value'], ['ev', 'Sort: Risk EV'], ['net_hr', 'Sort: Net $/hr'], ['tvl', 'Sort: TVL'], ['g7', 'Sort: 7d'], ['odds', 'Sort: Odds'], ['age', 'Sort: Age']], state.sort, (v) => { state.sort = v; state.sortDir = 'desc'; writeHash(); render(); }),
el('button', { type: 'button', class: 'btn-reset', text: 'Reset', onclick: () => { Object.assign(state, { search: '', cohort: 'all', category: 'all', chain: 'all', verdict: 'all', sort: 'implied', sortDir: 'desc', page: 1 }); writeHash(); render(); } }),
]);

const pills = [['Cohort', state.cohort], ['Category', state.category], ['Chain', state.chain], ['Verdict', state.verdict], ['Sort', state.sort]].filter((x, i) => x[1] !== (i === 4 ? 'implied' : 'all')).map((x) => `${x[0]}: ${x[1]}`);
if (q) pills.push(`Query: "${q}"`);
const totalTvl = filtered.reduce((s, r) => s + r.tvl_usd, 0), totalImp = filtered.reduce((s, r) => s + r.implied_value_usd, 0);
const totalPages = Math.max(1, Math.ceil(filtered.length / state.perPage));
if (state.page > totalPages) state.page = totalPages;
const slice = filtered.slice((state.page - 1) * state.perPage, state.page * state.perPage);

return el('div', null, [
controls,
el('div', { class: 'filter-strip' }, [
el('div', { class: 'pill-row' }, [el('span', { text: `Showing ${filtered.length} of ${rows.length} pre-token rows` }), ...pills.map((p) => el('span', { class: 'f-pill', text: p }))]),
el('span', { class: 'num', text: `Filtered TVL: ${fmtUsd(totalTvl)} · Sum Implied: ${fmtUsd(totalImp)}` }),
]),
el('div', { class: 'tbl-wrap' }, [
el('table', null, [
el('thead', null, el('tr', null, [th('Rank', 0, 'implied'), th('Protocol & Sector'), th('TVL', 1, 'tvl'), th('7d', 1, 'g7'), th('Age', 1, 'age'), th('Implied Value (P25-P75)', 1, 'implied'), th('Odds / EV', 1, 'odds'), th('Farm Verdict', 1, 'net_hr')])),
el('tbody', null, slice.map((r) => {
const vCls = r.econ.verdict === 'FARM' ? 'b-farm' : r.econ.verdict === 'WATCH' ? 'b-watch' : 'b-skip';
const gCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
return el('tr', { onclick: () => openDetail(r.slug) }, [
td(`#${r.rank}`, 'num'),
el('td', null, [
el('div', { class: 'p-name' }, [r.name, ' ', el('span', { class: `badge ${r.cohort === 'watchlist' ? 'b-wl' : 'b-early'}`, text: r.cohort === 'watchlist' ? 'WL' : 'EARLY' }), r.sibling_token_flag ? el('span', { class: 'badge b-sib', text: 'SIBLING' }) : null]),
el('div', { class: 'p-sub', text: `${r.category || 'Other'} · ${r.chains.slice(0, 3).join(', ') || '-'}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}` }),
]),
td(fmtUsd(r.tvl_usd), 'r num'), td(fmtPct(r.change_7d), `r num ${gCls}`), td(fmtAge(r.age_days), 'r num'),
el('td', { class: 'r num' }, [el('b', { text: fmtUsd(r.implied_value_usd) }), el('span', { class: 'rng', text: `${fmtUsd(r.p25_value_usd)} - ${fmtUsd(r.p75_value_usd)}` })]),
el('td', { class: 'r num' }, [el('span', { text: `${Math.round(r.token_odds * 100)}%` }), el('span', { class: 'rng', text: `EV ${fmtUsd(r.expected_value_usd)}` })]),
el('td', { class: 'r num' }, [el('span', { class: `badge ${vCls}`, text: `${r.econ.verdict} $${r.econ.net_per_hr.toFixed(0)}/hr` }), el('span', { class: 'rng', text: `${r.econ.chain} · $${r.econ.cost_usd.toFixed(1)} cost` })]),
]);
})),
]),
pagerBar(filtered.length, totalPages),
]),
gateFooter(),
]);
};

const renderSubTable = (list, bucketKey, bucketOpts, headers, rowFn, placeholder) => {
const tp = Math.max(1, Math.ceil(list.length / state.perPage));
if (state.page > tp) state.page = tp;
return el('div', null, [
el('div', { class: 'controls' }, [el('input', { type: 'search', placeholder, value: state.search, oninput: (e) => { state.search = e.target.value; state.page = 1; render(); } }), sel(bucketOpts, state[bucketKey], (v) => { state[bucketKey] = v; state.page = 1; render(); })]),
el('div', { class: 'tbl-wrap' }, [el('table', null, [el('thead', null, el('tr', null, headers)), el('tbody', null, list.slice((state.page - 1) * state.perPage, state.page * state.perPage).map(rowFn))]), pagerBar(list.length, tp)]),
]);
};

const renderLiveTab = () => {
const q = state.search.trim().toLowerCase(), list = DATA.live.filter((r) => (state.liveBucket === 'all' || r.bucket === state.liveBucket) && (!q || `${r.name} ${r.slug}`.toLowerCase().includes(q)));
return renderSubTable(list, 'liveBucket', [['all', `All live (${DATA.live.length})`], ['clean_comp', `Clean Comps (${DATA.counts.live_clean})`], ['non_core_comp', 'Non-Core with Mcap (36)'], ['ticker_only', 'Ticker-Only No Mcap (288)']],
[th('Protocol'), th('Symbol'), th('Category'), th('Role'), th('TVL', 1), th('Market Cap', 1), th('Mcap/TVL', 1)],
(r) => el('tr', null, [td(r.name, 'p-name'), td(r.symbol || '-', 'num'), td(r.category || 'Other'), el('td', null, el('span', { class: `badge ${r.bucket === 'clean_comp' ? 'b-wl' : 'b-early'}`, text: r.bucket })), td(fmtUsd(r.tvl_usd), 'r num'), td(fmtUsd(r.mcap_usd), 'r num'), td(r.mcap_usd && r.tvl_usd ? `${(r.mcap_usd / r.tvl_usd).toFixed(3)}x` : '-', 'r num')]),
'Search live protocols...');
};

const renderQuarTab = () => {
const q = state.search.trim().toLowerCase(), list = DATA.quarantined.filter((r) => (state.quarBucket === 'all' || r.bucket === state.quarBucket) && (!q || `${r.name} ${r.reason}`.toLowerCase().includes(q)));
return renderSubTable(list, 'quarBucket', [['all', `All quarantined (${DATA.quarantined.length})`], ['parent_protocol', `Off-watchlist >=$50M parentProtocol (${DATA.counts.quar_parent})`], ['explicit_rule', `CEX / Bridge / Staking / Versioned (${DATA.counts.quar_explicit})`]],
[th('Protocol'), th('Category'), th('Quarantine Reason'), th('TVL', 1), th('7d', 1)],
(r) => el('tr', null, [td(r.name, 'p-name'), td(r.category || 'Other'), el('td', null, el('span', { class: 'badge b-skip', text: r.reason })), td(fmtUsd(r.tvl_usd), 'r num'), td(fmtPct(r.change_7d), 'r num')]),
'Search quarantined protocols...');
};

const buildRegressionSvg = (rows) => {
const W = 640, H = 188, L = 46, R = 14, T = 14, B = 24, x0 = Math.log10(5e6), dx = Math.log10(4e9) - x0, y0 = Math.log10(2e5), dy = Math.log10(3e9) - y0;
const sx = (v) => (L + ((Math.log10(Math.max(1, v)) - x0) / dx) * (W - L - R)).toFixed(1);
const sy = (v) => Math.max(T, Math.min(H - B, H - B - ((Math.log10(Math.max(1, v)) - y0) / dy) * (H - T - B))).toFixed(1);
const vm = DATA.val_model, b = state.beta, pred = (tvl) => Math.exp(vm.alpha + b * Math.log(tvl / 5e7));
const band = `${sx(5e6)},${sy(pred(5e6) * Math.exp(vm.q75))} ${sx(3.5e9)},${sy(pred(3.5e9) * Math.exp(vm.q75))} ${sx(3.5e9)},${sy(pred(3.5e9) * Math.exp(vm.q25))} ${sx(5e6)},${sy(pred(5e6) * Math.exp(vm.q25))}`;
const grid = [
...[5e6, 5e7, 5e8, 3e9].map((t) => `<line x1="${sx(t)}" y1="${T}" x2="${sx(t)}" y2="${H - B}" stroke="#263244" stroke-dasharray="2,3"/><text x="${sx(t)}" y="${H - 7}" fill="#62748b" font-size="9.5" text-anchor="middle">${fmtUsd(t)}</text>`),
...[1e6, 1e7, 1e8, 1e9].map((y) => `<line x1="${L}" y1="${sy(y)}" x2="${W - R}" y2="${sy(y)}" stroke="#263244" stroke-dasharray="2,3"/><text x="${L - 5}" y="${Number(sy(y)) + 3}" fill="#62748b" font-size="9.5" text-anchor="end">${fmtUsd(y)}</text>`),
].join('');
const peers = (DATA.clean_live_pts || []).map((p) => `<circle cx="${sx(p.tvl)}" cy="${sy(p.mcap)}" r="2.7" fill="#38bdf8" fill-opacity="0.58"/>`).join('');
const wls = rows.filter((r) => r.cohort === 'watchlist').map((r) => `<circle cx="${sx(r.tvl_usd)}" cy="${sy(r.implied_value_usd)}" r="3.1" fill="#22c58b" stroke="#0b0f14" stroke-width="0.8"/>`).join('');
const w = el('div');
w.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="reg-svg">${grid}<polygon points="${band}" fill="#22c58b" fill-opacity="0.12"/><line x1="${sx(5e6)}" y1="${sy(pred(5e6))}" x2="${sx(3.5e9)}" y2="${sy(pred(3.5e9))}" stroke="#22c58b" stroke-width="2"/>${peers}${wls}<text x="${W - R}" y="${T + 10}" fill="#8fa3ba" font-size="9.5" text-anchor="end">Blue: 92 Comps · Green: Huber (beta=${b.toFixed(3)}) + P25-P75 · 40 Watchlist</text></svg>`;
return w.firstChild;
};

const renderAuditTab = (rows) => {
const vm = DATA.val_model, om = DATA.odds_model;
const sb = (s) => el('span', { class: `badge ${s === 'KEPT' ? 'b-farm' : s.startsWith('PRUNED') ? 'b-skip' : 'b-early'}`, text: s });
const sld = (l, vt, min, max, st, v, fn) => el('div', { class: 'slider-box' }, [el('label', null, [el('span', { text: l }), el('span', { class: 'num', text: vt })]), el('input', { type: 'range', min, max, step: st, value: v, oninput: (e) => { fn(Number(e.target.value)); render(); } })]);
const pnl = (t, sub, h2, h3, trs) => el('section', { class: 'panel' }, [el('h2', { text: t }), el('p', { class: 'sub', text: sub }), el('div', { class: 'tbl-wrap' }, el('table', { class: 'mini-tbl' }, [el('thead', null, el('tr', null, [th('Term'), th(h2, 1), th(h3, 1), th('Gate', 1)])), el('tbody', null, trs)]))]);
return el('div', null, [
el('div', { class: 'audit-grid' }, [
pnl(`Valuation Model: Double Held-Out Gate (n=${vm.n})`, `Huber+Ridge in log(mcap). Kept iff beating BOTH CV5 & Size5 RMSE (starter ${vm.starter_baseline.rmse}).`, 'CV5 RMSE', 'Size5 RMSE', vm.audit.map((a) => el('tr', null, [td(a.term), td(String(a.cv_rmse), 'r num'), td(String(a.size_rmse), 'r num'), el('td', { class: 'r' }, sb(a.status))]))),
pnl(`Launch Odds Model: Double Held-Out Gate (n=${om.n})`, 'Stratified CV5 + <$35M -> >=$35M holdout. Kept iff reducing LL on BOTH with causal sign.', 'CV5 LL (AUC)', 'Size LL (AUC)', om.audit.map((a) => el('tr', null, [td(a.term), td(`${a.cv_ll} (${a.cv_auc})`, 'r num'), td(`${a.size_ll} (${a.size_auc})`, 'r num'), el('td', { class: 'r' }, sb(a.status))]))),
]),
el('div', { class: 'audit-grid' }, [
el('section', { class: 'panel' }, [el('h2', { text: 'Log-Log Valuation Fit: 92 Live Comps vs 40 Watchlist' }), el('p', { class: 'sub', text: 'Sublinear TVL^0.401 + Hier Macro->Cat EB + out-of-fold P25-P75 band.' }), buildRegressionSvg(rows)]),
el('section', { class: 'panel' }, [
el('h2', { text: 'Interactive Model Sandbox (Live 178-Row Recompute)' }), el('p', { class: 'sub', text: 'Stress-test TVL elasticity, hierarchical EB, or pruned 7d growth.' }),
el('div', { class: 'sandbox-grid' }, [sld('TVL Elasticity', state.beta.toFixed(3), '0.20', '0.80', '0.01', state.beta, (v) => { state.beta = v; }), sld('Hier EB Scale', `${state.ebScale.toFixed(2)}x`, '0.00', '1.50', '0.05', state.ebScale, (v) => { state.ebScale = v; }), sld('7d Growth Stress', state.growthWeight.toFixed(2), '0.00', '0.60', '0.05', state.growthWeight, (v) => { state.growthWeight = v; })]),
el('div', { style: 'margin-top:8px;display:flex;justify-content:space-between;align-items:center' }, [
el('span', { class: 'p-sub', text: `#1: ${rows[0].name} (${fmtUsd(rows[0].implied_value_usd)}) · #2: ${rows[1].name} (${fmtUsd(rows[1].implied_value_usd)})` }),
el('button', { type: 'button', class: 'btn-reset', text: 'Reset Model', onclick: () => { state.beta = DATA.val_model.beta_tvl; state.ebScale = 1.0; state.growthWeight = 0.0; render(); } }),
]),
]),
]),
]);
};

const dialog = el('dialog', { class: 'detail', id: 'detail' });
dialog.addEventListener('close', () => { state.detail = null; writeHash(); });
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dialog.open) dialog.close(); });

const openDetail = (slug) => {
const rows = computedRows(), r = rows.find((x) => x.slug === slug);
if (!r) return;
state.detail = slug; writeHash(); dialog.textContent = '';
const recomp = MODEL.scoreProtocol(r, DATA.val_model, DATA.odds_model, { beta: state.beta, ebScale: state.ebScale, growthWeight: state.growthWeight });
const steps = MODEL.farmSteps(r, r.econ), vCls = r.econ.verdict === 'FARM' ? 'b-farm' : r.econ.verdict === 'WATCH' ? 'b-watch' : 'b-skip';
const e2k = MODEL.estimateFarmEconomics(r, 2500), e10k = MODEL.estimateFarmEconomics(r, 10000), e50k = MODEL.estimateFarmEconomics(r, 50000);
const sens = [[2500, e2k], [10000, e10k], [50000, e50k]].map(([c, e]) => kv(`$${c / 1e3}k Wallet`, `$${e.net_per_hr.toFixed(1)}/hr`, e.net_per_hr >= 0 ? 'pos' : 'neg'));
sens.push(kv('Breakeven Share', `${r.econ.breakeven_pct}%`));

dialog.appendChild(el('div', { class: 'dlg-head' }, [
el('div', null, [
el('div', { class: 'p-sub' }, [`Rank #${r.rank} of ${rows.length} · `, el('span', { class: `badge ${r.cohort === 'watchlist' ? 'b-wl' : 'b-early'}`, text: r.cohort === 'watchlist' ? 'WATCHLIST >=$50M' : 'EARLY RADAR' }), r.age_imputed ? el('span', { class: 'badge b-sib', text: 'AGE UNLISTED (PRIOR)' }) : null, r.sibling_token_flag ? el('span', { class: 'badge b-sib', text: `SIBLING ROOT: ${r.sibling_match}` }) : null]),
el('h2', { text: r.name }), el('div', { class: 'p-sub', text: `${r.category || 'Other'} (${r.macro}) · Chains: ${r.chains.join(', ') || 'Unnamed'} · Listed: ${r.listed_at || 'Unreported'}` }),
]),
el('button', { type: 'button', class: 'dlg-close', text: 'Close', onclick: () => dialog.close() }),
]));

dialog.appendChild(el('div', { class: 'dlg-body' }, [
el('div', null, [
el('div', { class: 'dlg-card' }, [
el('h3', { text: '1. Model-Implied Value Decomposition' }),
el('div', { class: 'kv-grid' }, [kv('Snapshot TVL', fmtUsd(r.tvl_usd)), kv('7d Flow', fmtPct(r.change_7d)), kv('Hier EB Shift', `${r.cat_shift_pct >= 0 ? '+' : ''}${r.cat_shift_pct}%`), kv('Bear (P25)', fmtUsd(r.p25_value_usd)), kv('Implied Value', fmtUsd(r.implied_value_usd), 'pos'), kv('Bull (P75)', fmtUsd(r.p75_value_usd))]),
el('div', { class: 'eq-box', text: `P50 = exp(${DATA.val_model.alpha.toFixed(2)} + ${state.beta.toFixed(3)}*ln(TVL/$50M) + hierEB) · OOF Smear ${DATA.val_model.oof_smear}x -> Mean ${fmtUsd(recomp.mean_value_usd)}` }),
el('div', { class: 'recompute num', text: `Live scoreProtocol: ${fmtUsd(recomp.implied_value_usd)}${recomp.implied_value_usd === r.implied_value_usd ? ' (exact match to board.json)' : ' (sandbox)'}` }),
]),
el('div', { class: 'dlg-card' }, [
el('h3', { text: '2. Peer Launch Odds & 3 Size-Matched Live Comps' }),
el('div', { class: 'kv-grid', style: 'margin-bottom:7px' }, [kv('Age No Token', fmtAge(r.age_days)), kv('Launch Odds', `${Math.round(r.token_odds * 100)}%`), kv('Risk-Adj EV', fmtUsd(r.expected_value_usd))]),
el('table', { class: 'mini-tbl' }, [
el('thead', null, el('tr', null, [th('Live Peer'), th('TVL', 1), th('Mcap', 1), th('Mcap/TVL', 1)])),
el('tbody', null, r.peers.map((c) => el('tr', null, [td(`${c.name}${c.same_cat ? ' *' : ''}`), td(fmtUsd(c.tvl_usd), 'r num'), td(fmtUsd(c.mcap_usd), 'r num'), td(`${c.multiple.toFixed(2)}x`, 'r num')]))),
]),
]),
]),
el('div', null, el('div', { class: 'dlg-card' }, [
el('h3', null, [`3. Costed Farm Verdict (${fmtUsd(r.econ.capital_usd)} / 90d) `, el('span', { class: `badge ${vCls}`, text: r.econ.verdict })]),
el('div', { class: 'kv-grid' }, [kv('Net $/hr', `$${r.econ.net_per_hr.toFixed(2)}/hr`, r.econ.net_per_hr >= 0 ? 'pos' : 'neg'), kv('90d Gas+Slip', `$${r.econ.cost_usd.toFixed(2)}`), kv('Effort / Chain', `${r.econ.total_mins}m · ${r.econ.chain}`)]),
el('div', { class: 'sens-row' }, sens),
el('ol', { class: 'steps-ol' }, steps.map((s) => { const idx = s.indexOf(' Cost: '); return el('li', null, [idx >= 0 ? s.slice(0, idx) : s, el('span', { class: 's-meta', text: idx >= 0 ? s.slice(idx + 1) : '' })]); })),
])),
]));
if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', '');
};

function render() {
const rows = computedRows();
app.textContent = '';
const shell = el('div', { class: 'shell' }, [headerView(), integrityStrip(), tabsBar()]);
shell.appendChild(state.tab === 'radar' ? renderRadarTab(rows) : state.tab === 'live' ? renderLiveTab() : state.tab === 'quarantined' ? renderQuarTab() : renderAuditTab(rows));
app.appendChild(shell);
if (!dialog.isConnected) app.appendChild(dialog);
if (state.detail) openDetail(state.detail);
}
readHash();
render();
})();
