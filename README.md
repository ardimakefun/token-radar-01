# Pre-Token Launch Radar (`v6-championship`)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ardimakefun/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ardimakefun/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Deterministic, offline-ready DefiLlama pre-token launch radar built for **make.fun** (`token-radar-01`).

## Methodology & Double Held-Out Verification

All parameters are fitted deterministically from `/input/snapshot.json` (`as_of: 2026-11-14`, `758` tracked protocols, `$50M` watchlist floor) with zero hardcoded protocol names and zero network calls.

### 1. 758-Protocol Integrity Reconciliation
- **40 Watchlist (`>=$50M`)**: 100% of `snapshot.watchlist` covered.
- **138 Early Radar (`<$50M`)**: Clean pre-token protocols passing non-CEX/Bridge/Liquid-Staking/Wrapped/Versioned filters (`4` flagged `SIBLING` where slug root matches a live-token protocol).
- **416 Live-Token Comps**: `92` clean core valuation peers (`mcap_usd > 0`, `tvl_usd > 0`), `36` non-core with market cap, and `288` ticker-only protocols.
- **164 Quarantined**: `20` off-watchlist `>=$50M` protocols (hidden DefiLlama `parentProtocol` sub-products) and `144` explicit rule exclusions (`CEX`, `Bridge`, `Canonical Bridge`, `Liquid Staking`, `Liquid Restaking`, `Restaked BTC`, wrapped/staked/versioned products).
- **Exact Identity**: `40 + 138 + 416 + 164 = 758`.

### 2. Double Held-Out Valuation Model (`dashboard/model.js`)
Fitted via Huber-IRLS (`delta = 1.5`) + Ridge (`lambda = 1.0`) in `log(mcap_usd)` on the `92` clean live peers, with **6-Macro-Sector → Category Hierarchical Empirical Bayes (`minN = 3, k = 6`)** separating `Staking/Wrapper` from `Infra/Apps` so passive wrappers/validators do not inherit `Privacy`/`Token Locker` multiples. Candidate terms are kept **only if they improve RMSE on BOTH**:
- **Test 1 (`CV5`)**: 5-fold stratified CV by `mcap_usd` rank
- **Test 2 (`Size5`)**: 5-fold contiguous TVL-quintile out-of-size CV

| Term | CV5 RMSE | Size5 RMSE | Gate |
| --- | ---: | ---: | --- |
| Constant (mean `log mcap`) | 2.0378 | 2.1041 | ANCHOR |
| `+ log(TVL / $50M)` (`beta = 0.4015`) | 1.9635 | 1.9395 | **KEPT** |
| `+ 6-Macro->Cat EB (minN=3, k=6)` | **1.8991** | **1.8627** | **KEPT** |
| `+ 7d TVL growth` | 1.9131 | 1.8800 | PRUNED |
| `+ log(age_days / 365)` | 1.9112 | 1.9016 | PRUNED |
| `+ log(chain_count)` | 1.9007 | 1.8508 | PRUNED |

Starter `radar-1` baseline on the same `92` peers: **RMSE 2.1893** (MAE 1.6778). Empirical out-of-fold P25/P75 log-residuals provide Bear/Base/Bull valuation bands, while out-of-fold winsorized **Duan smearing (`2.1961x`)** calibrates mean launch pool expectations alongside 3 same-sector live peers.

### 3. Double Held-Out Token Launch Odds Model
Fitted via L2 Logistic Regression (`lambda = 3.0`) on `cleanAll` (`n = 422`), keeping terms that reduce log-loss on **both** stratified 5-fold CV (`CV5`) and `<$35M -> >=$35M` out-of-size holdout (`Size`) with causal sign:
- **KEPT**: `+ log(age) + censor_control` (`CV5 LL = 0.6060`, `AUC = 0.760`; `Size LL = 0.6815`, `AUC = 0.727`) and `+ Hier Sector EB prior` (**`CV5 LL = 0.5940`, `AUC = 0.740`; `Size LL = 0.6436`, `AUC = 0.756`** vs constant `0.6809` / `0.7034`).
- **PRUNED**: `log(TVL)` (fails Size holdout `0.9040`), `log(chain_count)` (fails CV5), and `7d TVL growth` (`PRUNED (reverse-sign)` due to post-TGE outflow selection bias).

### 4. Costed 90-Day Farm Verdicts, 8-Step Playbooks & 4 Screenshots
- `estimateFarmEconomics` covers **67 exact DefiLlama chain gas profiles (0 unmapped fallbacks)**, category slippage, tiered whale dilution (`TVL^0.72` above `$50M`), Duan-smeared airdrop pool calibration, and wrapper/pool verdict guardrails (`141 FARM / 27 WATCH / 10 SKIP`, 8 steps `60..151` chars each).
- 4 `1440×900` screenshots: `1-board.png`, `2-detail.png` (`OpenTrade` with 3 same-sector `RWA *` peers), `3-filtered.png` (Watchlist `FARM` sorted by `Net $/hr`), and `4-audit.png` (double held-out gate tables + inline SVG 92-comp regression scatter plot + live sandbox).

## Run Locally

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Outputs `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`, and `out/dossier.json` (`809,994` bytes total, `64,044` text bytes — 100% untruncated).

## Submitting to make.fun (`token-radar-01`)

From inside the unpacked `token-radar-01-kit`:

1. `node cli/makefun.mjs bundle --repo <repo-path> --out transcripts.tar.gz`
2. `node cli/makefun.mjs check --kit . --repo <repo-path> --transcripts transcripts.tar.gz`
3. `node cli/makefun.mjs submit --competition token-radar-01 --repo-url <url> --commit <sha> --title "<title>" --bundle transcripts.tar.gz --keypair <wallet.json>`
