# Defib

**When a reactive contract runs out of REACT, Defib decides in the next block whether reviving it is worth the money.**

[Live site](https://defib-reactive.vercel.app) · [Demo video (2:42)](https://youtu.be/A69T9Uf_2kc) · [Ward](https://defib-reactive.vercel.app/ward) · [Check a contract](https://defib-reactive.vercel.app/check) · [Proof](#proof-nothing-here-is-a-mockup) · [How it decides](#how-defib-decides) · [Run it](#run-it) · [Limits](#limits)

![Defib dashboard: rhythm strips for each watched reactive contract, with FUND, ESCALATE and HOLD tags](docs/cover.png)

Reactive contracts pay for every reaction. When the money runs out, the system contract blacklists them and they stop, silently. On Lasna, **29 other builders' contracts went dark in the 24 hours before 30 November 2026, 10:30 UTC**, and **5 of them had been reverting**, so a refill would only have paid for more reverts. The fix everyone reaches for is an auto-refill, the approach of Reactivate (2nd place, BUIDL with REACT 2025). **Reactivate refills. Defib decides whether to.**

Defib is a reactive contract that watches other reactive contracts through the network's own accounting events. In the reactive transaction that follows a blackout, it decides:

| Decision | When | What Defib does, in the same transaction |
|---|---|---|
| **FUND** | The patient was doing work | `depositTo` the debt plus a full dose |
| **ESCALATE** | The triage network rates the top-up as risky | `depositTo` the debt plus a quarter dose (a test dose) |
| **HOLD** | The patient reverted since it was last funded | Pays nothing |

Every decision is then paged to Ethereum Sepolia through a callback. The neural network that makes the FUND-or-ESCALATE call runs inside `react()`. It was trained on every blackout on Lasna since the Omni upgrade.

**What the network adds over the rule.** On contracts held out of training, "hold if it reverted" alone stops 34 of 62 wasted top-ups. With the network deciding the revert-free cases, Defib stops or limits 48. The cost: 19 working contracts get a test dose instead of a full one, and they are still revived. You can see it live: the Silent patients never reverted, so the rule alone would have paid each of them about 0.205 lREACT. The network rated them risky, so Defib paid about 0.055 ([incident](https://defib-reactive.vercel.app/incident/0xd9e07579c49af5b1f52d6e2e69e07c33debf2a92b29d78f04a47df1b18d4e6d1)).

This only works on Reactive Network. Defib's inputs are the system contract's own `BlacklistContract`, `WhitelistContract`, `ReactiveContractReverted` and `CallbackRequest` events. Its action is the system contract's `depositTo`. Remove those, and there is nothing to watch and no way to act.

## Proof: nothing here is a mockup

Everything below is live on Reactive Lasna (chain 5318007) and Ethereum Sepolia (chain 11155111). Click it.

| Contract | Chain | Address |
|---|---|---|
| Defib (watcher + triage network) | Lasna | [`0x4AD69E17A1ED7e1199F7BA8EBbf17c3d6BCA967a`](https://lasna.reactscan.net/address/0x4AD69E17A1ED7e1199F7BA8EBbf17c3d6BCA967a) |
| DefibPager (incident log) | Ethereum Sepolia | [`0x3E684DFA2C849CF4385C964004F5F7Dae95E96af`](https://sepolia.etherscan.io/address/0x3E684DFA2C849CF4385C964004F5F7Dae95E96af) |
| PingSource (demo origin) | Ethereum Sepolia | [`0x95AaFd5bF151996E12c84DCb2a01D427AFACb8AC`](https://sepolia.etherscan.io/address/0x95AaFd5bF151996E12c84DCb2a01D427AFACb8AC) |

All addresses and setup transactions are in [`deployments/`](deployments/). Sources are verified: Defib and the patients on Sourcify (Lasna), the pager, ping source and sinks on Blockscout (Sepolia).

### The full loop, three times

One run with three demo patients that behave differently, so each produces a different decision. Each row runs from origin event to callback:
- a ping on Sepolia;
- the patient reacting on Lasna until its reserves are gone;
- the system contract blacklisting it;
- Defib's decision in the **next Lasna block**;
- the page landing on Sepolia.

| Patient | Behaviour | Ping (Sepolia) | Blackout (Lasna) | Defib decision (Lasna) | Page (Sepolia) | Paid |
|---|---|---|---|---|---|---|
| Broken | `react()` reverts every time | [0x415c…](https://sepolia.etherscan.io/tx/0x415cfd880c3fe196ae5d4aa4001731e4c297ccf7a713b845c7145fb75ab928d3) | [block 9604492](https://lasna.reactscan.net/tx/0xa0539948b1527869c20025a2064ec8e48dd9aa5236b4c6d11fdb90e072313cc6) | [**HOLD**, block 9604493](https://lasna.reactscan.net/tx/0x7d4e33a29d0c35c67046c7f22c69517ce400482ee7cfa26044cb175fc19a9550) | [0x7fbd…](https://sepolia.etherscan.io/tx/0x7fbd68205935ce2704c26452400044be2b0ad47a19d65d816df5be2c5ba483aa) | 0 |
| Silent | Reacts but never produces a callback | [0x4a8f…](https://sepolia.etherscan.io/tx/0x4a8f61e635a9ef1b396094d9c8fc0d46ca59aa4e87878447f753b016591038fd) | [block 9604503](https://lasna.reactscan.net/tx/0xf20b47b3dd00a2176285a33cf3619f9f3f3e37a6be1b8a0d13fae13d0a251a34) | [**ESCALATE**, block 9604504](https://lasna.reactscan.net/tx/0xd9e07579c49af5b1f52d6e2e69e07c33debf2a92b29d78f04a47df1b18d4e6d1) | [0xe697…](https://sepolia.etherscan.io/tx/0xe6979d591a21d489723bbdb3bec1fe02e55b0a336ae558e75b3eabf05395f14d) | 0.0552 lREACT |
| Heartbeat | Sends a heartbeat callback per ping | [0x1ee0…](https://sepolia.etherscan.io/tx/0x1ee029072e57f9f3187bfc2b68dcc45647e7a75b3fa4282b5420871ea6d89867) | [block 9604514](https://lasna.reactscan.net/tx/0x41ae8e4a335718622da4f463329b22963ec227e811831d38028108eae19320bb) | [**FUND**, block 9604515](https://lasna.reactscan.net/tx/0xa8207b966eb35dff32c2d72737c997e0df73bf7e80b42fa0416f2aef84173763) | [0x6ac1…](https://sepolia.etherscan.io/tx/0x6ac114a4228eeebb261e911dbeba08de40a2164428598bbd1dd90fc7a3062859) | 0.2076 lREACT |

**Measured latency.** Every decision so far landed in the block after the blackout: +1 block, 9 of 9 incidents, 1 to 2 seconds. From blackout to page on Sepolia: 12 s, one Sepolia block, for every page delivered after the gas fix. In the FUND and ESCALATE transactions, the system contract's `WhitelistContract` event fires inside Defib's own reactive transaction, so the patient is back in service before the block closes.

Every incident is also on the [ward](https://defib-reactive.vercel.app/ward), and each one has its own trace page (for example the [FUND decision above](https://defib-reactive.vercel.app/incident/0xa8207b966eb35dff32c2d72737c997e0df73bf7e80b42fa0416f2aef84173763)) showing the six inputs the network saw and its score against the threshold. Raw receipts for all of them are saved in [`docs/evidence/`](docs/evidence/), in case the testnets reset.

### Verify without trusting this README

No wallet, no keys. These need only [Foundry](https://getfoundry.sh):

```bash
# 1. The broken patient is still dark: Defib refused to pay its debt
cast call 0x8888888888888888888888888888888888888888 "debt(address)(uint256)" \
  0x8F183894aE907ed7711B50C10c5211EdEbEd1a83 --rpc-url https://lasna-rpc.rnk.dev/

# 2. The heartbeat patient was revived and kept working: its sink on Sepolia holds the last ping it answered
cast call 0x1f10128da3e021abD698F8C71AB98B158e1C276e "last()(uint256)" \
  --rpc-url https://ethereum-sepolia-rpc.publicnode.com

# 3. Ask Defib what it would decide for any admitted patient right now (runs the network on-chain)
cast call 0x4AD69E17A1ED7e1199F7BA8EBbf17c3d6BCA967a "triage(address)(uint8,int256,int256[6])" \
  0x163D303864E29bd78A91BEfC4423bD5854d49568 --rpc-url https://lasna-rpc.rnk.dev/
```

The test suite runs from a clean clone, with no keys and no network:

```bash
git clone --recursive https://github.com/nicholas-source/defib && cd defib/contracts
forge test   # 21 tests, including bit-exact parity between the Solidity network and the Python model
```

## How Defib decides

```mermaid
flowchart LR
  P[Patient reactive contract] -- runs out of reserves --> S[System contract 0x8888…8888]
  S -- BlacklistContract, ReactiveContractReverted, CallbackRequest --> D[Defib react]
  D -- reverted since funded --> H[HOLD: pay nothing]
  D -- otherwise --> N[Triage network 6→8→1]
  N -- risky --> E[ESCALATE: depositTo debt + test dose]
  N -- otherwise --> F[FUND: depositTo debt + full dose]
  H & E & F -- callback --> G[DefibPager on Ethereum Sepolia]
```

1. **Subscriptions.** [`_watch`](contracts/src/Defib.sol#L207-L214) subscribes to four system-contract events for each admitted patient. `CallbackRequest` is filtered on its *sender* topic, so Defib pays only for its own patients' events, not for the whole network.
2. **Vitals.** [`react`](contracts/src/Defib.sol#L129-L151) keeps per-patient counters for the current funding epoch: reverts, callbacks, earlier blackouts, and when it was last funded.
3. **Triage.** [`triage`](contracts/src/Defib.sol#L154-L162) turns those counters and the live debt into six features ([`DefibFeatures.sol`](contracts/src/DefibFeatures.sol)). Any revert means HOLD. Otherwise the network in [`DefibModel.sol`](contracts/src/DefibModel.sol) scores the blackout, and the riskiest tenth get a test dose.
4. **Act.** [`_incident`](contracts/src/Defib.sol#L164-L185) calls `depositTo` on the system contract, capped by the patient's budget and Defib's balance, and [`_page`](contracts/src/Defib.sol#L187-L205) requests the callback to [`DefibPager.onIncident`](contracts/src/DefibPager.sol#L31).

### The network, and how it was trained

The training data is every Omni-era system event on Lasna, from 7 October to 30 November 2026: 90,023 events, collected with [`model/collect.py`](model/collect.py). [`model/build_dataset.py`](model/build_dataset.py) turns each blackout that somebody later paid off into one row:
- **Features:** the patient's behaviour in the epoch that just ended.
- **Label:** whether the top-up bought any work. It counts as *wasted* if the paid epoch produced no callback and the contract either reverted or went dark again within 6 hours.

That gives 361 blackouts across 190 contracts, of which 62 were wasted top-ups.

[`model/train.py`](model/train.py) trains a 6→8→1 ReLU network on the revert-free blackouts (the cases the revert rule cannot decide). It folds the input scaling into the first layer and exports integer weights to Solidity. The Solidity and Python versions produce identical scores on 40 real rows (`test_modelParityWithPython`).

The scores below come from 5-fold cross-validation grouped by contract, so no contract is in both the training and the test set:

| Policy | Wasted top-ups stopped or limited | Good contracts held | Good contracts given a test dose |
|---|---|---|---|
| Refill whatever goes dark | 0 / 62 | 0 | 0 |
| Hold if it reverted | 34 / 62 | 1 | 0 |
| **Defib: hold if reverted, then the network** | **48 / 62** | **1** | **19** |

Reproduce it: `python model/collect.py lasna model/data/lasna.jsonl 5261000`, then `build_dataset.py` and `train.py`. Results land in [`model/report.json`](model/report.json).

## Check any contract

The site's [**Check a contract**](https://defib-reactive.vercel.app/check) page does the same for any reactive contract on Lasna, including ones Defib doesn't watch:
- It replays the contract's last ~2 days of system events.
- It runs the same integer network in TypeScript ([`web/lib/model.ts`](web/lib/model.ts)).
- It asks [Reactive MCP](https://dev.reactive.network/reactive-mcp)'s `get_rc_health` for a second opinion.

Try `0x35c0c5fc4c4b4c09848d73def2119fd09d882d16`, a stranger's contract that reverted and then went dark: Defib says HOLD, and Reactive MCP independently reports it as `IN_DEBT_BLOCKED`.

## Keeping it alive through judging

A scheduled function on Vercel ([`web/app/api/pulse/route.ts`](web/app/api/pulse/route.ts), every 30 minutes) sends one ping on Ethereum Sepolia to the Heartbeat and Silent patients of run t2. Their reserves run down, they go dark, and Defib decides again on its own. The function has no public URL; only Vercel's scheduler can call it. It signs with a dedicated wallet that holds a little Sepolia ETH and can do nothing else; the key is an encrypted environment variable. The ward shows the last ping and links to it. [`.github/workflows/pinger.yml`](.github/workflows/pinger.yml) sends the same pings on demand.

## Run it

```bash
# contracts: build, test, deploy (needs a funded key in .env: DEPLOYER_PRIVATE_KEY)
cd contracts && forge test
scripts/deploy.sh sepolia        # Defib on Lasna; pager, ping source and sinks on Ethereum Sepolia
scripts/trio.sh t2 6             # deploy three demo patients and ping them until they go dark
python3 scripts/inspect.py deployments/trio-t2.json 600   # the timeline from system events

# dashboard
python3 scripts/manifest.py && cd web && npm install && npm run dev
```

Testnet lREACT comes from Reactive's faucet: send Sepolia ETH to `0x9b9BB25f1A81078C544C829c5EB7822d747Cf434` with `request(address)`, at a rate of 1 ETH to 100 lREACT.

## Things that broke, and what fixed them

- **Callbacks that never arrived.** The first pager got a 300k gas limit. Reactive MCP's `trace_reactive_tx` showed that the callback proxy keeps about 200k for its own accounting, so only ~74k reached the target. Limits are now 700k for the pager and 400k for heartbeats; fees are charged on gas actually used.
- **A pager that ran out of gas on Sepolia but not in replay.** `cast run` replayed the failed delivery successfully at 162k gas, yet the real transaction failed at 524k. The difference was the cost of creating new storage slots on Ethereum Sepolia. The pager is now event-first and writes at most two slots per incident (`test_incidentWritesAtMostTwoSlots`).
- **Lasna logs carry `blockTimestamp: 0x0`.** The dashboard treats zero as missing and reads block times directly.

## Limits

- **Testnet only.** Lasna and Ethereum Sepolia. Not deployed on Reactive mainnet. Not audited.
- **Most patients are ours.** Defib watches contracts its owner admits. Because `depositTo` needs no cooperation from the target, it also watches six contracts deployed by other builders on Lasna, with a budget of 0.5 lREACT each ([`deployments/strangers.json`](deployments/strangers.json)). Until one of them goes dark, the recorded decisions are about our own demo patients.
- **The network is modest.** Among contracts that never reverted, it ranks wasted top-ups at AUC 0.80 out of sample, barely above the best single signal (0.79, callbacks). Most of Defib's value comes from the revert rule. The network's job is to combine weaker signals into one number the contract can act on, and a wrong call costs a smaller dose, not a dead contract.
- **The labels are inferred from events.** A contract that does useful work without ever sending a callback can look wasted. On Lasna that is a minority, but it is not zero.
- **Destination-side debt is not handled.** Defib revives reactive contracts on Lasna. A callback contract that owes the callback proxy on its destination chain is outside its reach today.
- **The first two incidents have no page.** They happened before the gas-limit fix, so their callbacks failed (see above). They are kept in the record, not hidden.

## Repository

| Path | What |
|---|---|
| [`contracts/`](contracts/) | Foundry project: `Defib`, `DefibPager`, the generated `DefibModel`, demo patients, 21 tests |
| [`model/`](model/) | Data collection, labelling, training, Solidity export, parity vectors |
| [`web/`](web/) | Next.js site: landing with an incident replay, `/ward`, `/check`, `/incident/[tx]`. Deployed from `main` to [defib-reactive.vercel.app](https://defib-reactive.vercel.app) |
| [`scripts/`](scripts/) | Deploy, demo trio, timeline inspector, dashboard manifest |
| [`deployments/`](deployments/) | Every address and setup transaction |
| [`docs/evidence/`](docs/evidence/) | Raw receipts and a dashboard snapshot |

MIT licensed.
