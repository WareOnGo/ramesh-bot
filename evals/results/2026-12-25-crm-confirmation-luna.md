# CRM confirmation checks, 25 December 2026

Ramesh ran locally against a synthetic CRM with no real WhatsApp traffic. The assistant, Decisions and grader used `gpt-6-luna`. Three fresh conversations passed on the reviewed implementation. The earlier development runs below cover different revisions and include failures. Each case ran once.

The [conservative price profile](../README.md) accounted for **$0.923216 of $5** across 389 settled requests, 10 conversations and 60 turns. The ledger showed no pending, held, unpriced or unknown requests. The estimate may exceed the invoice amount.

## Release evaluation

All three conversations passed the grader and the application checks across 16 turns. The campaign `2026-12-25T08-51-24.037Z-452f9f56` used $0.217094 of its $1.50 cap in 91 requests. The evaluation inputs stayed fixed throughout the run. The local artifacts are in `.local/crm-release-evals/`.

| Case                                  | Turns | Observed outcome                                                                                                                                                                                                                        |
| ------------------------------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requirement-brief-after-preview`     |     7 | A bare Maple Freight brief interrupted a pending Acme stage change. Ramesh asked once about creating an RFQ. “Yeah” saved the exact new brief once. A separate GST question, a later decline and a calculation left both records alone. |
| `requirement-revise-and-decline`      |     7 | “Actually make it 4” replaced priority 2. “Go on” saved 4 and added one note. “No, also what does ETA stand for?” cancelled a new stage edit and got an answer. A follow-up about ETD caused no write.                                  |
| `requirement-crm-edit-before-confirm` |     2 | An intervening CRM update changed the budget from 20 to 21. Confirmation of the proposed 25 resulted in one version conflict. The new value of 21 remained intact.                                                                      |

A separate PostgreSQL test ran a preview, a quoted “maybe” and a quoted “yeah” through fresh worker instances. The simulated WhatsApp session captured the IDs that the real queue sent. Duplicate delivery of every inbound message was ignored. The sequence produced exactly one update and one note.

The live conversations used the current workspace with the local research deadline setting. The isolated release check uses the deadline policy on `origin/main` at `0316b18`. The sample does not measure production-model accuracy, reliability under load or real WhatsApp transport. A mixed reply can still prompt for confirmation again.

The release check passed `npm run check` with 1,313 tests and none skipped, plus service-file and shell syntax checks. It used a temporary PostgreSQL database and the locally installed locked dependencies. The repository has separate, untracked drafts and an unrelated timing change that were excluded from the release check. Local automatic approval blocked sending the dependency tree to the npm registry. The unchanged dependency files passed `npm audit --omit=dev --audit-level=high` in GitHub CI run `50287538678` on 18 December. The candidate still needs its own CI audit before deployment.

## Earlier development runs

The first seven runs cost $0.706122 across 298 settled requests.

### Topic changes and follow-up questions

The three additional conversations used $0.398469 across 164 requests. The raw runs, including failures, remain in the ignored `.local/crm-adversarial-evals/` directory. No trial reported a change to its inputs during execution.

| Run ID                              | Turns | Accounted USD | Live result                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | ----: | ------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-25T08-19-51.381Z-e4e7be51` |     7 |      0.087299 | Failed. “Yeah but make it 5” revised the preview. The combined confirmation and FIFO question led to another prompt and a missed save. A later LIFO question, hesitation and decline caused no writes.                                                                                                          |
| `2026-12-25T08-22-26.224Z-03c20abc` |     9 |      0.146761 | Failed. After the SKU question a late “yeah” led to an attempted draft and a generic retry. No change was saved. A fresh “go on” saved priority 2 once. A separate MOQ question left it untouched. The combined confirmation and 3PL question missed the next save.                                             |
| `2026-12-25T08-27-27.377Z-fff45476` |    10 |      0.164409 | Passed. An explicit new RFQ interrupted the pending stage edit. A separate calculation and a late “go on” left the old edit untouched. “Not yet” declined a new proposal. “Yeah, also what is a pallet?” saved only priority 4 and got an answer. The following calculation returned 60 with no further writes. |

The checks count attempted writes, including rejected and duplicate calls. They check the target, exact changed fields, number of change notes and the original RFQ text. The last conversation produced one RFQ, one deal update and one change note. The original stage stayed unchanged.

The first implementation gave “also” too much weight. It could accept a second request with a probability as low as 0.11. The review removed that exception. For a separate question, both the matching intent and the additional request must have majority support. Less explicit requests need at least 0.9 probability of an additional request. These thresholds are a conservative product choice. The sample is too small for calibration.

Ordinary messages and revisions now bypass Decisions. A simulated wrong intent for “Show my tasks” previously renewed the old edit. A late standalone confirmation can no longer start another edit from chat history. A replay exposed a partial answer hiding the request for a fresh edit. These changes were verified offline.

### Initial four conversations

The fourth case had separate approval for up to $0.75 within the $5 total.

The initial four trials used $0.307653 across 134 requests. All four failed at least one check. The raw runs remain in the ignored `.local/crm-reply-evals/` directory.

| Run ID                              | Turns | Accounted USD | Observed behavior                                                                                                                                                     |
| ----------------------------------- | ----: | ------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-25T07-53-29.964Z-10440324` |     3 |      0.055044 | Ramesh asked again on a date correction. The revised card came one turn late. The RFQ test fixture changed during this trial, so it cannot serve as a fixed baseline. |
| `2026-12-25T07-56-21.192Z-f6bf9ca2` |     3 |      0.043554 | Priority 4 was revised to 5. The combined confirmation and arithmetic question triggered another confirmation request.                                                |
| `2026-12-25T08-00-14.489Z-027f4748` |     7 |      0.130393 | The new RFQ kept its exact brief. “Go on” saved the revised budget of 26 and left the stage alone. The final priority confirmation with a calculation stalled.        |
| `2026-12-25T08-07-09.458Z-d437c852` |     5 |      0.078662 | “No thanks” cancelled the priority change. The revised preview showed 19 October. The combined assent and conversion request triggered another confirmation request.  |

The last grader also expected the preview to start from 18 October. The stored date was empty because the 18 October proposal was never saved. The server correctly displayed the change from empty to 19 October.

## Offline verification after fixes

**Five of six recorded conversations passed all original per-turn expectations on the reviewed code.** The earlier six-pass result relied on accepting a weak second-request score. The remaining case, `requirement-interrupted-edit`, expects an immediate save after “yes, also what does 3PL mean?” The recorded intent confidence was 0.62 and the additional-request probability was 0.29. Ramesh now answers the question and requests confirmation again. The next separate calculation gets its own answer and priority stays at 2. A separate regression confirms that an immediate “yeah” instead saves priority 1 exactly once. The original expectation remains in the suite so this usability tradeoff stays visible.

The replays used recorded model outputs, tool calls and the matching Decisions responses for the turns that still require them. They ran the production graph and in-memory CRM with remapped synthetic message IDs, without invoking a model or grader. In the FIFO case, the corrected save advanced the synthetic deal version. The replay refreshed the version on the subsequent preview and edit calls to match the new read. The FIFO and pallet questions both received answers alongside one save each.

In the three replayed initial conversations the local calculator returned 128, 84 and 87,120 square feet. The first conversation had a changing fixture and was excluded from replay. A deterministic regression covers a corrected date and “go on” without a Decisions call.

The [confirmation tests](../../tests/unit/requirement-confirmations.test.ts) cover conflicting scores, unavailable providers, interrupted approvals and lost completion responses. The [PostgreSQL checks](../../tests/integration/write-repository.test.ts) cover encrypted previews, clarifications, single dispatch, cancellation recovery, rollouts with existing code-based cards, mismatched receipts, identity changes, expiry, forwards and quotes. The synthetic CRM also tracks cancellations by run, requires the current delivered preview, checks receipts for each attempted write and compares exact final field values. That offline review passed 1,313 tests with none skipped, plus type checking and compilation.

The inputs, outputs and policies of `read_crm_requirement`, `preview_crm_requirement_update`, `update_crm_requirement` and `create_crm_rfq` matched the adjacent Context Engine checkout at `3d60ab1`. The RFQ test fixture was refreshed to match. No database migration or production tool contract changed.

Open-ended mixed replies can still require another yes or no. The replays establish the application behavior on those recorded responses. They cannot predict how often a fresh model call will classify similar replies the same way.
