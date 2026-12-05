// Deterministic v5 valuation (Hierarchical Macro->Category EB), stratified launch-odds, and costed farm engine.
(function (root) {
'use strict';
const DAY_MS = 86400000, TVL_REF = 5e7;
const EXCL_CATS = { Bridge: 1, 'Canonical Bridge': 1, 'Liquid Staking': 1, 'Liquid Restaking': 1, 'Restaked BTC': 1, CEX: 1 };
const VERSION_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRAP_RE = /\b(wrapped|staked|staking)\b/i, EXCH_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v), finite = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
const isTokened = (p) => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
const macroSector = (c) => (
['Staking Pool', 'Restaking', 'Anchor BTC', 'Decentralized BTC', 'Stablecoin Wrapper'].includes(c) ? 'Staking/Wrapper'
: ['Lending', 'CDP', 'Collateral Markets', 'Uncollateralized Lending', 'Dual-Token Stablecoin'].includes(c) ? 'Credit/CDP'
: ['Dexs', 'Liquidity Manager', 'Derivatives', 'Basis Trading', 'Options', 'Prediction Market', 'Interest Rate Derivatives'].includes(c) ? 'Trading/Perps'
: ['Yield', 'Yield Aggregator', 'Risk Curators', 'Onchain Capital Allocator', 'Farm', 'Leveraged Farming', 'Indexes'].includes(c) ? 'Yield/Curators'
: ['RWA', 'CeDeFi', 'Insurance', 'Payments', 'Crypto Card Issuer'].includes(c) ? 'RWA/Payments' : 'Infra/Apps'
);
const hashSlug = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const ageDaysOf = (p, asOfMs) => { if (!p.listed_at) return null; const t = Date.parse(p.listed_at + 'T00:00:00Z'); return Number.isFinite(t) ? Math.max(1, Math.round((asOfMs - t) / DAY_MS)) : null; };
const exclReason = (p) => (p.category && EXCL_CATS[p.category]) ? `Excluded category (${p.category})` : VERSION_RE.test(p.name) ? 'Versioned deployment suffix' : WRAP_RE.test(p.name) ? 'Wrapped or staking derivative' : EXCH_RE.test(p.name) ? 'Exchange-branded custody product' : null;
const parseSnapshot = (raw) => { const d = JSON.parse(raw); if (!d || !Array.isArray(d.protocols) || !Array.isArray(d.watchlist)) throw new Error('Invalid snapshot'); return d; };

const classifyUniverse = (snapshot) => {
const asOfMs = Date.parse(snapshot.as_of + 'T00:00:00Z'), wlSet = new Set(snapshot.watchlist), liveRoots = new Set();
for (const p of snapshot.protocols) if (isTokened(p)) { liveRoots.add(p.slug); const rt = p.slug.split('-')[0]; if (rt.length >= 4) liveRoots.add(rt); }
const rankedPool = [], liveAll = [], cleanLive = [], cleanAll = [], quarantined = [];
for (const p of snapshot.protocols) {
const age = ageDaysOf(p, asOfMs), excl = exclReason(p), macro = macroSector(p.category || 'Other');
if (isTokened(p)) {
const bucket = p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? (excl === null ? 'clean_comp' : 'non_core_comp') : 'ticker_only';
const lp = { ...p, age_days: age, macro, bucket };
liveAll.push(lp); if (bucket === 'clean_comp') cleanLive.push(lp); if (excl === null) cleanAll.push({ ...lp, y_tok: 1 });
continue;
}
if (wlSet.has(p.slug)) {
const wp = { ...p, cohort: 'watchlist', age_days: age, age_imputed: p.listed_at === null, macro, sibling_token_flag: false, sibling_match: null };
rankedPool.push(wp); cleanAll.push({ ...wp, y_tok: 0 });
} else if (excl !== null) {
quarantined.push({ ...p, reason: excl, bucket: 'explicit_rule' });
} else if (p.tvl_usd >= snapshot.floor_usd) {
quarantined.push({ ...p, reason: 'Off-watchlist >=$50M (hidden parentProtocol)', bucket: 'parent_protocol' });
} else {
const seg = p.slug.split('-')[0], sib = seg.length >= 4 && liveRoots.has(seg) ? seg : null;
const ep = { ...p, cohort: 'early', age_days: age, age_imputed: p.listed_at === null, macro, sibling_token_flag: sib !== null, sibling_match: sib };
rankedPool.push(ep); cleanAll.push({ ...ep, y_tok: 0 });
}
}
return { asOfMs, rankedPool, liveAll, cleanLive, cleanAll, quarantined };
};

const solveLinear = (A) => {
const k = A.length;
for (let i = 0; i < k; i++) {
let m = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
[A[i], A[m]] = [A[m], A[i]];
const piv = Math.abs(A[i][i]) < 1e-12 ? 1e-12 : A[i][i];
for (let j = i; j <= k; j++) A[i][j] /= piv;
for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i]; for (let j = i; j <= k; j++) A[r][j] -= f * A[i][j]; }
}
return A.map((row) => row[k]);
};
const dot = (x, b) => x.reduce((s, v, i) => s + v * b[i], 0);
const quantile = (s, q) => (!s.length ? 0 : s[Math.floor((s.length - 1) * q)] + (s[Math.ceil((s.length - 1) * q)] - s[Math.floor((s.length - 1) * q)]) * (((s.length - 1) * q) % 1));

const huberRidge = (X, y, lam = 1, delta = 1.5, iters = 15) => {
const n = X.length, k = X[0].length; let w = new Array(n).fill(1), b = new Array(k).fill(0);
for (let it = 0; it < iters; it++) {
const A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { A[j][k] += w[i] * X[i][j] * y[i]; for (let l = 0; l < k; l++) A[j][l] += w[i] * X[i][j] * X[i][l]; }
for (let j = 1; j < k; j++) A[j][j] += lam;
b = solveLinear(A);
for (let i = 0; i < n; i++) { const res = Math.abs(y[i] - dot(X[i], b)); w[i] = res <= delta ? 1 : delta / res; }
}
return b;
};

const fitHierResiduals = (rows, resids, ebK = 6, minN = 3) => {
const cr = {}, mr = {}, macroAdj = {}, catAdj = {};
rows.forEach((p, i) => {
const c = p.category || 'Other', m = p.macro || macroSector(c), r = clamp(resids[i], -2.5, 2.5);
(cr[c] = cr[c] || []).push(r); (mr[m] = mr[m] || []).push(r);
});
Object.keys(mr).forEach((m) => {
const a = mr[m], mu = a.reduce((s, v) => s + v, 0) / a.length, sh = a.length >= minN ? (a.length / (a.length + ebK)) * mu : 0;
macroAdj[m] = { n: a.length, raw_mean: Number(mu.toFixed(4)), shrunk: Number(sh.toFixed(4)) };
});
Object.keys(cr).forEach((c) => {
const a = cr[c], m = macroSector(c), mSh = macroAdj[m] ? macroAdj[m].shrunk : 0, mu = a.reduce((s, v) => s + v, 0) / a.length;
catAdj[c] = { n: a.length, macro: m, raw_mean: Number(mu.toFixed(4)), shrunk: Number((a.length >= minN ? mSh + (a.length / (a.length + ebK)) * (mu - mSh) : mSh).toFixed(4)) };
});
return { macroAdj, catAdj };
};

const fitValuationModel = (cleanLive) => {
const ebK = 6, lTvl = (p) => Math.log(Math.max(1, p.tvl_usd) / TVL_REF), gC = (p) => clamp(finite(p.change_7d, 0), -50, 100) / 100;
const lAge = (p) => Math.log((p.age_days || 365) / 365), lCh = (p) => Math.log(Math.max(1, p.chains.length));
const specs = [
{ id: 'const', label: 'Constant (mean log mcap)', eb: false, fn: () => [1] },
{ id: 'tvl', label: '+ log(TVL / $50M)', eb: false, fn: (p) => [1, lTvl(p)] },
{ id: 'tvl_heb', label: '+ 6-Macro->Cat EB (minN=3, k=6)', eb: true, fn: (p) => [1, lTvl(p)] },
{ id: 'tvl_heb_g', label: '+ 7d TVL growth', eb: true, fn: (p) => [1, lTvl(p), gC(p)] },
{ id: 'tvl_heb_age', label: '+ log(age_days / 365)', eb: true, fn: (p) => [1, lTvl(p), lAge(p)] },
{ id: 'tvl_heb_ch', label: '+ log(chain_count)', eb: true, fn: (p) => [1, lTvl(p), lCh(p)] },
];
const foldA = new Map(), foldB = new Map(), qS = Math.ceil(cleanLive.length / 5);
cleanLive.slice().sort((a, b) => a.mcap_usd - b.mcap_usd || (a.slug < b.slug ? -1 : 1)).forEach((p, i) => foldA.set(p.slug, i % 5));
cleanLive.slice().sort((a, b) => a.tvl_usd - b.tvl_usd || (a.slug < b.slug ? -1 : 1)).forEach((p, i) => foldB.set(p.slug, Math.floor(i / qS)));

const evalSplits = (spec, fm) => {
let se = 0, ae = 0, cnt = 0; const resids = [];
for (let f = 0; f < 5; f++) {
const tr = cleanLive.filter((p) => fm.get(p.slug) !== f), te = cleanLive.filter((p) => fm.get(p.slug) === f);
const Xtr = tr.map(spec.fn), ytr = tr.map((p) => Math.log(p.mcap_usd)), b = huberRidge(Xtr, ytr, 1, 1.5, 15);
const hier = spec.eb ? fitHierResiduals(tr, ytr.map((y, i) => y - dot(Xtr[i], b)), ebK, 3) : null;
for (const p of te) {
let pred = dot(spec.fn(p), b);
if (hier) { const c = p.category || 'Other', m = p.macro || macroSector(c); pred += hier.catAdj[c] ? hier.catAdj[c].shrunk : hier.macroAdj[m] ? hier.macroAdj[m].shrunk : 0; }
const err = Math.log(p.mcap_usd) - pred; se += err * err; ae += Math.abs(err); resids.push(err); cnt++;
}
}
resids.sort((a, b) => a - b);
const smear = resids.reduce((s, r) => s + Math.exp(clamp(r, -2, 2)), 0) / resids.length;
return { rmse: Number(Math.sqrt(se / cnt).toFixed(4)), mae: Number((ae / cnt).toFixed(4)), q25: quantile(resids, 0.25), q75: quantile(resids, 0.75), smear: Number(smear.toFixed(4)) };
};

let seBase = 0, aeBase = 0;
for (const p of cleanLive) {
const err = Math.log(p.mcap_usd) - Math.log(Math.max(1, Math.round(p.tvl_usd * 0.25 * (1 + clamp(finite(p.change_7d, 0), -60, 120) / 200) * (0.6 + (Math.min(p.age_days || 365, 1095) / 1095) * 0.4))));
seBase += err * err; aeBase += Math.abs(err);
}
const audit = []; let keptSpec = specs[0], bestCv = Infinity, bestSize = Infinity, oofQ = { q25: -1, q75: 1, smear: 2 };
specs.forEach((spec, idx) => {
const m1 = evalSplits(spec, foldA), m2 = evalSplits(spec, foldB), p1 = idx === 0 || m1.rmse < bestCv - 0.001, p2 = idx === 0 || m2.rmse < bestSize - 0.001, kept = idx === 0 || (p1 && p2);
if (kept) { keptSpec = spec; bestCv = m1.rmse; bestSize = m2.rmse; oofQ = { q25: m1.q25, q75: m1.q75, smear: m1.smear }; }
audit.push({ id: spec.id, term: spec.label, cv_rmse: m1.rmse, cv_mae: m1.mae, size_rmse: m2.rmse, size_mae: m2.mae, pass_test1: p1, pass_test2: p2, status: idx === 0 ? 'ANCHOR' : kept ? 'KEPT' : 'PRUNED' });
});
const Xall = cleanLive.map(keptSpec.fn), yall = cleanLive.map((p) => Math.log(p.mcap_usd)), betaVec = huberRidge(Xall, yall, 1, 1.5, 15);
const hier = fitHierResiduals(cleanLive, yall.map((y, i) => y - dot(Xall[i], betaVec)), ebK, 3);
return {
n: cleanLive.length, alpha: Number(betaVec[0].toFixed(6)), beta_tvl: Number(betaVec[1].toFixed(6)), eb_k: ebK,
macro_adj: hier.macroAdj, cat_adj: hier.catAdj, q25: Number(oofQ.q25.toFixed(4)), q75: Number(oofQ.q75.toFixed(4)), oof_smear: oofQ.smear,
cv_rmse: bestCv, size_rmse: bestSize, starter_baseline: { rmse: Number(Math.sqrt(seBase / cleanLive.length).toFixed(4)), mae: Number((aeBase / cleanLive.length).toFixed(4)) }, audit,
};
};

const fitLogit = (X, y, lam = 3) => {
const n = X.length, k = X[0].length, w = new Array(k).fill(0);
for (let it = 0; it < 25; it++) {
const g = new Array(k).fill(0), A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
for (let i = 0; i < n; i++) {
const p = 1 / (1 + Math.exp(-clamp(dot(X[i], w), -30, 30))), wt = Math.max(1e-6, p * (1 - p)), d = p - y[i];
for (let j = 0; j < k; j++) { g[j] += d * X[i][j]; for (let l = 0; l < k; l++) A[j][l] += wt * X[i][j] * X[i][l]; }
}
for (let j = 1; j < k; j++) { g[j] += lam * w[j]; A[j][j] += lam; }
for (let j = 0; j < k; j++) A[j][k] = g[j];
const st = solveLinear(A); for (let j = 0; j < k; j++) w[j] -= st[j];
}
return w;
};

const fitOddsModel = (cleanAll) => {
const lAge = (p) => (p.listed_at ? Math.log(p.age_days / 365) : 0), censor = (p) => (p.listed_at ? 0 : 1);
const lTvl = (p) => Math.log(Math.max(1, p.tvl_usd) / TVL_REF), gC = (p) => clamp(finite(p.change_7d, 0), -50, 100) / 100, lCh = (p) => Math.log(Math.max(1, p.chains.length));
const specs = [
{ id: 'const', label: 'Base rate (constant)', eb: false, fn: () => [1] },
{ id: 'age', label: '+ log(age) + censor_control', eb: false, fn: (p) => [1, lAge(p), censor(p)] },
{ id: 'age_heb', label: '+ Hier Sector EB prior', eb: true, fn: (p) => [1, lAge(p), censor(p)] },
{ id: 'age_heb_tvl', label: '+ log(TVL / $50M)', eb: true, fn: (p) => [1, lAge(p), censor(p), lTvl(p)] },
{ id: 'age_heb_ch', label: '+ log(chain_count)', eb: true, fn: (p) => [1, lAge(p), censor(p), lCh(p)] },
{ id: 'age_heb_g', label: '+ 7d TVL growth (selection check)', eb: true, revSign: true, fn: (p) => [1, lAge(p), censor(p), gC(p)] },
];
const foldA = new Map();
cleanAll.filter((p) => p.y_tok === 1).sort((a, b) => hashSlug(a.slug) - hashSlug(b.slug)).forEach((p, i) => foldA.set(p.slug, i % 5));
cleanAll.filter((p) => p.y_tok === 0).sort((a, b) => hashSlug(a.slug) - hashSlug(b.slug)).forEach((p, i) => foldA.set(p.slug, i % 5));

const buildPriorStats = (rows) => {
const base = rows.reduce((s, p) => s + p.y_tok, 0) / rows.length, cs = {}, ms = {};
for (const p of rows) {
const c = p.category || 'Other', m = p.macro || macroSector(c);
(cs[c] = cs[c] || { s: 0, n: 0 }).s += p.y_tok; cs[c].n++; (ms[m] = ms[m] || { s: 0, n: 0 }).s += p.y_tok; ms[m].n++;
}
return (p) => {
const c = p.category || 'Other', m = p.macro || macroSector(c), mst = ms[m] || { s: 0, n: 0 }, cst = cs[c] || { s: 0, n: 0 };
const mp = (mst.s + 10 * base) / (mst.n + 10), cp = cst.n >= 3 ? (cst.s + 12 * mp) / (cst.n + 12) : mp;
return Math.log(cp / (1 - cp));
};
};

const evalOddsSplits = (spec, splits) => {
let ll = 0, brier = 0, cnt = 0, wPos = true; const preds = [];
for (const [tr, te] of splits) {
const priorFn = buildPriorStats(tr), mkX = (p) => (spec.eb ? [...spec.fn(p), priorFn(p)] : spec.fn(p));
const w = fitLogit(tr.map(mkX), tr.map((p) => p.y_tok), spec.eb ? 3 : 2);
if (spec.revSign && w[3] < 0) wPos = false;
for (const p of te) {
const pr = clamp(1 / (1 + Math.exp(-dot(mkX(p), w))), 1e-6, 1 - 1e-6);
ll += -(p.y_tok * Math.log(pr) + (1 - p.y_tok) * Math.log(1 - pr)); brier += (pr - p.y_tok) ** 2; preds.push({ pr, y: p.y_tok }); cnt++;
}
}
const pos = preds.filter((d) => d.y === 1), neg = preds.filter((d) => d.y === 0); let wins = 0;
for (const a of pos) for (const b of neg) wins += a.pr > b.pr ? 1 : a.pr === b.pr ? 0.5 : 0;
return { ll: Number((ll / cnt).toFixed(4)), brier: Number((brier / cnt).toFixed(4)), auc: Number(((pos.length && neg.length) ? wins / (pos.length * neg.length) : 0.5).toFixed(3)), wPos };
};

const cvSplits = [0, 1, 2, 3, 4].map((f) => [cleanAll.filter((p) => foldA.get(p.slug) !== f), cleanAll.filter((p) => foldA.get(p.slug) === f)]);
const sizeSplits = [[cleanAll.filter((p) => p.tvl_usd < 35e6), cleanAll.filter((p) => p.tvl_usd >= 35e6)]];
const audit = []; let keptSpec = specs[0], bestCvLl = Infinity, bestSizeLl = Infinity, bestCvAuc = 0.5;
specs.forEach((spec, idx) => {
const m1 = evalOddsSplits(spec, cvSplits), m2 = evalOddsSplits(spec, sizeSplits), p1 = idx === 0 || m1.ll < bestCvLl - 0.001, p2 = idx === 0 || m2.ll < bestSizeLl - 0.001, kept = idx === 0 || (p1 && p2 && m1.wPos);
if (kept) { keptSpec = spec; bestCvLl = m1.ll; bestSizeLl = m2.ll; bestCvAuc = m1.auc; }
audit.push({ id: spec.id, term: spec.label, cv_ll: m1.ll, cv_auc: m1.auc, size_ll: m2.ll, size_auc: m2.auc, pass_test1: p1, pass_test2: p2, status: idx === 0 ? 'ANCHOR' : !m1.wPos ? 'PRUNED (reverse-sign)' : kept ? 'KEPT' : 'PRUNED' });
});

const priorAll = buildPriorStats(cleanAll);
const wFinal = fitLogit(cleanAll.map((p) => (keptSpec.eb ? [...keptSpec.fn(p), priorAll(p)] : keptSpec.fn(p))), cleanAll.map((p) => p.y_tok), 3);
const catLogit = {}, macroLogit = {};
for (const p of cleanAll) {
const c = p.category || 'Other', m = p.macro || macroSector(c);
if (catLogit[c] === undefined) catLogit[c] = Number(priorAll(p).toFixed(6));
if (macroLogit[m] === undefined) macroLogit[m] = Number(priorAll({ category: '__unseen__', macro: m }).toFixed(6));
}
return { n: cleanAll.length, use_eb: keptSpec.eb, weights: wFinal.map((v) => Number(v.toFixed(6))), cat_prior_logit: catLogit, macro_prior_logit: macroLogit, cv_ll: bestCvLl, size_ll: bestSizeLl, cv_auc: bestCvAuc, audit };
};

const scoreProtocol = (p, valModel, oddsModel, overrides) => {
const ov = overrides || {}, beta = typeof ov.beta === 'number' ? ov.beta : valModel.beta_tvl, ebScale = typeof ov.ebScale === 'number' ? ov.ebScale : 1, gWt = typeof ov.growthWeight === 'number' ? ov.growthWeight : 0;
const c = p.category || 'Other', m = p.macro || macroSector(c);
const rawShift = valModel.cat_adj[c] ? valModel.cat_adj[c].shrunk : valModel.macro_adj[m] ? valModel.macro_adj[m].shrunk : 0;
const catShift = rawShift * ebScale;
const logPred = valModel.alpha + beta * Math.log(Math.max(1, p.tvl_usd) / TVL_REF) + catShift + gWt * (clamp(finite(p.change_7d, 0), -50, 100) / 100);
const implied = Math.max(1, Math.round(Math.exp(logPred))), p25 = Math.max(1, Math.round(Math.exp(logPred + valModel.q25))), p75 = Math.max(implied, Math.round(Math.exp(logPred + valModel.q75))), meanVal = Math.max(implied, Math.round(implied * (valModel.oof_smear || 1)));
const lAge = p.listed_at && p.age_days ? Math.log(p.age_days / 365) : 0;
const cLogit = typeof oddsModel.cat_prior_logit[c] === 'number' ? oddsModel.cat_prior_logit[c] : (oddsModel.macro_prior_logit[m] || 0);
const w = oddsModel.weights, z = w[0] + w[1] * lAge + (oddsModel.use_eb && w.length > 3 ? w[3] * cLogit : 0);
const odds = Number(clamp(1 / (1 + Math.exp(-z)), 0.05, 0.95).toFixed(4));
return { implied_value_usd: implied, mean_value_usd: meanVal, p25_value_usd: p25, p75_value_usd: p75, cat_shift_pct: Number(((Math.exp(catShift) - 1) * 100).toFixed(1)), token_odds: odds, expected_value_usd: Math.max(1, Math.round(implied * odds)) };
};

const findNearestComps = (p, cleanLive) => {
const logT = Math.log(Math.max(1, p.tvl_usd)), m = p.macro || macroSector(p.category || 'Other');
return cleanLive.map((c) => ({ c, d: Math.abs(Math.log(Math.max(1, c.tvl_usd)) - logT) + (c.category === p.category ? 0 : c.macro === m ? 1.2 : 2.8) }))
.sort((a, b) => a.d - b.d || (a.c.slug < b.c.slug ? -1 : 1)).slice(0, 3)
.map((x) => ({ slug: x.c.slug, name: x.c.name, category: x.c.category, tvl_usd: x.c.tvl_usd, mcap_usd: x.c.mcap_usd, multiple: Number((x.c.mcap_usd / Math.max(1, x.c.tvl_usd)).toFixed(3)), same_cat: x.c.category === p.category }));
};

const CHAIN_GAS = {
Stellar: 0.01, Algorand: 0.01, XRPL: 0.01, Ripple: 0.01, Proton: 0.01, Solana: 0.02, Sui: 0.02, Sonic: 0.02, Aptos: 0.02, Gnosis: 0.02, Near: 0.02, Ronin: 0.02, XION: 0.02, RISE: 0.02, Qubic: 0.02, 'Reya Network': 0.02, Kava: 0.02,
Polygon: 0.03, Sei: 0.03, 'Hyperliquid L1': 0.03, Hyperliquid: 0.03, Flare: 0.03, Noble: 0.03, Osmosis: 0.03, Manta: 0.03, Klaytn: 0.03, Tempo: 0.03, Fluent: 0.03,
Base: 0.04, Mode: 0.04, Mantle: 0.04, Unichain: 0.04, Ink: 0.04, Katana: 0.04, 'Plume Mainnet': 0.04, 'Robinhood Chain': 0.04, 'zkSync Era': 0.04,
Optimism: 0.05, Berachain: 0.05, Blast: 0.05, Monad: 0.05, Plasma: 0.05, Arc: 0.05, TAC: 0.05, BSquared: 0.05, 'Babylon Genesis': 0.05, Provenance: 0.05, Strato: 0.05,
Corn: 0.06, Hemi: 0.08, Arbitrum: 0.08, Binance: 0.08, BSC: 0.08, Starknet: 0.08, RSK: 0.08, Linea: 0.1, Canton: 0.1, Scroll: 0.12, Avalanche: 0.12, Mezo: 0.15, Stacks: 0.15, Cardano: 0.18, Bittensor: 0.25, Lightning: 0.35, Tron: 0.85, Bitcoin: 2.8, Ethereum: 6.5,
};
const pickChain = (chains) => (!chains || !chains.length ? { chain: 'Default EVM', tx_usd: 0.35 } : chains.reduce((best, ch) => { const f = typeof CHAIN_GAS[ch] === 'number' ? CHAIN_GAS[ch] : 0.35; return !best || f < best.tx_usd || (f === best.tx_usd && ch < best.chain) ? { chain: ch, tx_usd: f } : best; }, null));
const catProfile = (c) => (
['Risk Curators', 'Onchain Capital Allocator', 'Liquidity Manager'].includes(c) ? { grp: 'curator', bps: 4, sTx: 3, mTx: 2, sMin: 20, mMin: 10, air: 0.09 }
: ['Lending', 'CDP', 'Collateral Markets', 'Uncollateralized Lending'].includes(c) ? { grp: 'lending', bps: 5, sTx: 4, mTx: 2, sMin: 22, mMin: 10, air: 0.1 }
: c === 'Dexs' ? { grp: 'dex', bps: 12, sTx: 4, mTx: 4, sMin: 20, mMin: 12, air: 0.12 }
: ['Derivatives', 'Basis Trading', 'Prediction Market', 'Interest Rate Derivatives'].includes(c) ? { grp: 'perps', bps: 18, sTx: 5, mTx: 5, sMin: 25, mMin: 15, air: 0.12 }
: ['RWA', 'CeDeFi', 'Insurance', 'Crypto Card Issuer'].includes(c) ? { grp: 'rwa', bps: 10, sTx: 3, mTx: 2, sMin: 25, mMin: 10, air: 0.08 }
: ['Restaking', 'Staking Pool', 'Anchor BTC', 'Decentralized BTC'].includes(c) ? { grp: 'restake', bps: 6, sTx: 3, mTx: 2, sMin: 20, mMin: 10, air: 0.09 }
: { grp: 'yield', bps: 8, sTx: 3, mTx: 3, sMin: 20, mMin: 10, air: 0.1 }
);

const estimateFarmEconomics = (row, capitalUsd = 10000) => {
const cap = typeof capitalUsd === 'number' && capitalUsd > 0 ? capitalUsd : 10000, opt = pickChain(row.chains), prof = catProfile(row.category || 'Other');
const totalTxs = prof.sTx + 3 * prof.mTx + 2, gasUsd = Number((totalTxs * opt.tx_usd).toFixed(2)), slipUsd = Number(((cap * prof.bps) / 10000).toFixed(2)), costUsd = Number((gasUsd + slipUsd).toFixed(2)), totalMin = prof.sMin + 3 * prof.mMin;
const meanVal = row.mean_value_usd || Math.round(row.implied_value_usd * 2.196), effTvl = row.tvl_usd > 5e7 ? 5e7 * Math.pow(row.tvl_usd / 5e7, 0.72) : Math.max(row.tvl_usd, 5e6);
const grossEv = (cap / effTvl) * (meanVal * prof.air * 0.5) * row.token_odds, netEv = Number((grossEv - costUsd).toFixed(2)), netHr = Number((netEv / (totalMin / 60)).toFixed(2));
const breakevenPct = Number((((costUsd * effTvl) / (cap * Math.max(1, meanVal) * 0.5 * Math.max(0.05, row.token_odds))) * 100).toFixed(2));
const guardCat = ['Stablecoin Wrapper', 'Staking Pool', 'Payments'].includes(row.category);
const verdict = (row.sibling_token_flag || guardCat) ? (netHr >= 0 ? 'WATCH' : 'SKIP') : (netHr >= 20 && costUsd <= cap * 0.015 ? 'FARM' : netHr >= 0 ? 'WATCH' : 'SKIP');
return { capital_usd: cap, chain: opt.chain, tx_usd: opt.tx_usd, total_txs: totalTxs, gas_usd: gasUsd, slippage_usd: slipUsd, cost_usd: costUsd, total_mins: totalMin, gross_ev_usd: Number(grossEv.toFixed(2)), net_ev_usd: netEv, net_per_hr: netHr, breakeven_pct: breakevenPct, verdict, grp: prof.grp };
};

const fmtM = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}K`);
const farmSteps = (row, econ) => {
const e = econ || estimateFarmEconomics(row, 10000), ch = e.chain, cap = '$' + e.capital_usd.toLocaleString('en-US'), tx = `$${e.tx_usd.toFixed(2)}`, f2 = `$${(e.tx_usd * 2).toFixed(2)}`, f3 = `$${(e.tx_usd * 3).toFixed(2)}`, sh = `$${(e.slippage_usd * 0.5).toFixed(2)}`, tvl = fmtM(row.tvl_usd);
const g7 = row.change_7d === null ? 'n/a 7d' : `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}% 7d`, age = row.age_days ? `${row.age_days}d no token` : 'unlisted age';
const ACT = {
curator: [`vault cap vs ${tvl} TVL`, '75% into primary blue-chip vault', '25% into secondary vault for breadth', 'Claim & compound monthly for 90d'],
lending: [`utilization vs ${tvl} TVL (${g7})`, 'Supply core collateral (USDC/ETH/SOL)', 'Borrow correlated asset <=45% LTV (<=1.8x)', 'Rebalance health & harvest at 30/60/90d'],
dex: [`budget on ${ch} for volume & LP`, 'Run 4 swaps ($1.5k-$2.5k) over 4 weeks', `Add 70% to wide correlated LP on ${row.name}`, 'Collect fees & adjust range monthly (90d)'],
perps: [`OI caps vs ${tvl} TVL on ${row.name}`, 'Place delta-neutral maker limit orders', 'Park 30% in liquidity vault for duration', 'Keep 2-3 weekly maker fills/mo (90d)'],
rwa: [`eligibility on ${ch} (${age})`, 'Mint flagship T-bill/yield receipt', 'Use receipt as low-LTV DeFi collateral', `Hold 90d & audit yield vs ${tvl} depth`],
restake: [`withdrawal queue on ${row.name}`, 'Delegate native/LST across 2 operators', 'Hold restaked position untouched 90d', 'Monitor slashing & uptime monthly'],
yield: [`contract age (${age}) on ${row.name}`, `Enter deepest vault in ${tvl} TVL`, `Stake LP receipt in points gauge on ${ch}`, `Compound yield monthly & track ${g7}`],
}[e.grp];
const sib = row.sibling_token_flag ? `Sibling alert: root "${row.sibling_match}"; confirm separate token before sizing up. Cost: $0.00. Time: 5 min.` : `Verify ${row.name} governance for official snapshot dates. Cost: $0.00. Time: 4 min.`;
return [
`Route ${cap} onto ${ch} (${tx}/tx, cheapest of ${row.chains.length || 1} chains) and check ${ACT[0]}. Cost: ${f2}. Time: 8 min.`,
`${ACT[1]} on ${row.name}. Cost: ${sh}. Time: 9 min.`, `${ACT[2]}. Cost: ${tx}. Time: 7 min.`, `${ACT[3]}. Cost: ${f3}. Time: 14 min.`, sib,
`Track dilution vs ${tvl}: breakeven needs >=${e.breakeven_pct}% airdrop of ${fmtM(row.mean_value_usd || row.implied_value_usd)}. Cost: $0.00. Time: 3 min.`,
`Archive monthly proofs & ${ch} tx hashes for retroactive claim audit. Cost: $0.00. Time: 4 min.`,
`Unwind to base assets on ${ch} after TGE/season lock (${e.verdict}). Cost: $${(e.tx_usd * 2 + e.slippage_usd * 0.5).toFixed(2)}. Time: 8 min.`,
];
};

const buildRadar = (snapshot, overrides) => {
const uni = classifyUniverse(snapshot), valModel = fitValuationModel(uni.cleanLive), oddsModel = fitOddsModel(uni.cleanAll);
const scored = uni.rankedPool.map((p) => {
const sc = scoreProtocol(p, valModel, oddsModel, overrides), stub = { ...p, ...sc }, econ = estimateFarmEconomics(stub, 10000);
return { p, sc, peers: findNearestComps(p, uni.cleanLive), econ, steps: farmSteps(stub, econ) };
}).sort((a, b) => b.sc.implied_value_usd - a.sc.implied_value_usd || b.sc.expected_value_usd - a.sc.expected_value_usd || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
const board = [], radarRows = [], vc = { FARM: 0, WATCH: 0, SKIP: 0 };
scored.forEach((it, idx) => {
const rank = idx + 1; vc[it.econ.verdict] += 1;
board.push({ ...it.p, ...it.sc, rank, token_status: 'pre-token', farm_verdict: it.econ.verdict, net_per_hr: it.econ.net_per_hr, farm_steps: it.steps });
radarRows.push({ ...it.p, ...it.sc, rank, econ: it.econ, peers: it.peers });
});
const liveRows = uni.liveAll.slice().sort((a, b) => (b.mcap_usd || 0) - (a.mcap_usd || 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
const quarRows = uni.quarantined.slice().sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
return {
board,
radar: {
as_of: snapshot.as_of, source: String(snapshot.source || 'DefiLlama snapshot').replace(/https?:\/\//g, ''), floor_usd: snapshot.floor_usd, model_version: 'v6-championship',
counts: { total: snapshot.protocols.length, watchlist: snapshot.watchlist.length, early: radarRows.length - snapshot.watchlist.length, ranked: radarRows.length, live_total: liveRows.length, live_clean: uni.cleanLive.length, quarantined: quarRows.length, quar_parent: quarRows.filter((q) => q.bucket === 'parent_protocol').length, quar_explicit: quarRows.filter((q) => q.bucket === 'explicit_rule').length, verdicts: vc },
val_model: valModel, odds_model: oddsModel, clean_live_pts: uni.cleanLive.map((p) => ({ slug: p.slug, name: p.name, tvl: p.tvl_usd, mcap: p.mcap_usd })),
rows: radarRows, live: liveRows, quarantined: quarRows,
},
};
};

const boardIssue = (board, snapshot) => {
if (!Array.isArray(board) || board.length < 100 || board.length > 4000) return 'row count must be 100..4000';
const known = new Set(snapshot.protocols.map((p) => p.slug)), seen = new Set(); let prev = Infinity;
for (let i = 0; i < board.length; i++) {
const r = board[i];
if (!known.has(r.slug) || r.rank !== i + 1 || !Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14 || r.implied_value_usd > prev) return `bad row at ${r.slug}`;
prev = r.implied_value_usd;
if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `bad farm_steps at ${r.slug}`;
for (const s of r.farm_steps) { const l = String(s).trim().length; if (l < 20 || l > 600) return `bad step length at ${r.slug}`; }
seen.add(r.slug);
}
for (const s of snapshot.watchlist) if (!seen.has(s)) return `missing watchlist ${s}`;
return new Set(board.map((x) => x.implied_value_usd)).size < 2 ? 'identical implied values' : null;
};

const dataScript = (radar) => `window.__RADAR_DATA__ = ${JSON.stringify(radar)};\n`;
const api = { parseSnapshot, classifyUniverse, macroSector, scoreProtocol, estimateFarmEconomics, farmSteps, buildRadar, boardIssue, dataScript };
if (typeof module === 'object' && module.exports) module.exports = api; else root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
