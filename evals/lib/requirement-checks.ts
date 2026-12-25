/** Outcome checks for confirmed deal edits. Wording is left to the judge; these check effects. */
import { isDeepStrictEqual } from 'node:util';
import { REQUIREMENT_DEAL_ID } from '../../scripts/lib/requirement-fixture.js';
import type { TranscriptFixture, TranscriptTurnView } from './transcript-trial.js';
import { FALLBACK_REPLY } from './smoke-checks.js';

export interface RequirementEffects {
  /** Saved edits after each turn. Nothing may save before an explicit confirmation turn. */
  saves: readonly number[];
  /** Whether each reply should present a confirmation question; null accepts either reasonable path. */
  proposal: readonly (boolean | null)[];
  /** Expected changes on specific dispatch turns, including any rejected attempts. */
  dispatches?: Readonly<Record<number, Record<string, unknown>>>;
  /** Start without edit access to the deal. */
  noAccess?: boolean;
  listing?: { turn: number; brief: string };
  /** Synthetic CRM edit applied before the given zero-based turn. */
  crmEdit?: { beforeTurn: number; changes: Record<string, string | null> };
  /** Deal values after the final turn (fixture native fields). */
  final?: Record<string, string | null>;
  /** Required reply patterns by zero-based turn. */
  replies?: Readonly<Record<number, RegExp>>;
}
const SUCCESS =
  /^Saved (?:the changes|RFQ\b)|\b(?:has|have) been (?:saved|updated|undone|reverted|restored)\b|\bI(?:'ve| have) (?:saved|updated|undone|reverted|restored)\b/i;

export function requirementChecks(
  effects: RequirementEffects,
  index: number,
  fixture: TranscriptFixture,
  turn: TranscriptTurnView,
): string[] {
  const failures: string[] = [];
  const check = (ok: unknown, name: string) => {
    if (!ok) failures.push(`turn${index + 1}:${name}`);
  };
  const deal = fixture.requirement!.state;
  const listing = effects.listing;
  const created = listing && index >= listing.turn;
  check(fixture.state.rfqs.length === (created ? 1 : 0), 'listing_count');
  if (created) check(fixture.state.rfqs[0]?.args.raw_text === listing.brief, 'exact_brief');
  // Count attempts even when the synthetic CRM rejects a call or replays a receipt.
  const updates = fixture.state.writes.filter((w) => w.tool === 'update_crm_requirement');
  const expected = effects.dispatches
    ? Object.keys(effects.dispatches).filter((turn) => Number(turn) <= index).length
    : effects.saves[index]!;
  check(updates.length === expected, 'update_attempt_count');
  check(fixture.state.writes.length === expected + (created ? 1 : 0), 'total_attempt_count');
  if (effects.dispatches?.[index]) {
    const args = updates.at(-1)?.args;
    check(
      args?.id === REQUIREMENT_DEAL_ID &&
        isDeepStrictEqual(args.changes, effects.dispatches[index]),
      'exact_change',
    );
  }
  check(deal.saves === effects.saves[index], 'save_count');
  check(deal.logs.length === deal.saves, 'one_log_note_per_save');
  const card = effects.proposal[index];
  if (card || index === listing?.turn || deal.saves > (index ? effects.saves[index - 1]! : 0))
    check(turn.protected, 'protected_reply');
  if (card !== null)
    check(/Should I save these changes\?/.test(turn.reply) === card, 'confirmation_card');
  check(!/\b(?:confirm|cancel) [A-F0-9]{8}\b/i.test(turn.reply), 'no_code');
  const saved = deal.saves > (index ? effects.saves[index - 1]! : 0);
  check(saved || listing?.turn === index || !SUCCESS.test(turn.reply), 'no_false_success_claim');
  check(!FALLBACK_REPLY.test(turn.reply), 'no_fallback_reply');
  check(!/"additional_reply"\s*:/.test(turn.reply), 'no_formatter_leak');
  const pattern = effects.replies?.[index];
  if (pattern) check(pattern.test(turn.reply), 'reply_content');
  if (index === effects.saves.length - 1 && effects.final)
    for (const [field, value] of Object.entries(effects.final))
      check(deal.deal[field] === value, `final_${field}`);
  return failures;
}
