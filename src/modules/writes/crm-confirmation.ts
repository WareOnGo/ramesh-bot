import { standaloneCalculation } from '../assistant/calculator.js';
import type { WriteOperation } from './write.types.js';

export const CRM_REASK =
  'Nothing saved yet. Should I save the deal changes shown above? Please reply yes or no.';

export function crmCard(operation: WriteOperation) {
  const { toolName, executionMode, sourceFamily, previewText } = operation.payload;
  if (
    toolName !== 'update_crm_requirement' ||
    sourceFamily !== 'crm' ||
    executionMode !== 'confirmation' ||
    !previewText
  )
    return undefined;
  const expires = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(operation.expiresAt));
  return `${previewText}\n\nShould I save these changes? Reply yes or no by ${expires} (IST).`;
}

export type CrmIntent = 'confirm' | 'cancel' | 'modify' | 'clarify' | 'unrelated' | 'uncertain';
export type CrmClassifier = (
  card: string,
  reply: string,
  signal: AbortSignal,
  followUp?: string,
  connector?: string,
) => Promise<{
  intent: CrmIntent;
  additional: boolean;
}>;

/** Only a complete affirmative or negative clause can authorize a transition. The classifier
 * can veto it, but cannot supply an action, rewrite the message or select a CRM record. */
export function crmCommand(text: string) {
  const value = text.trim();
  const parts =
    /^(.{1,64}?)(?:[,!.]\s*|\s+)((?:and|aur)(?: also)?|also)\s+((?:show|list|find|get|tell me|what|when|where|how|who|calculate)\b.+)$/i.exec(
      value,
    );
  // A second sentence or a change of mind belongs to the normal conversation.
  if (parts && /[?!;]|\.(?:\s|$)/.test(parts[3]!.replace(/[?!.]$/, ''))) return undefined;
  if (
    parts &&
    /\b(?:but|except|instead|unless|before|wait|hold|actually|if|only|don['’]t|no|not|never|make|change|modify|edit|save|cancel|stop|first|nahi|lekin)\b/i.test(
      parts[3]!,
    )
  )
    return undefined;
  const phrase = (parts?.[1] ?? value)
    .toLowerCase()
    .replace(/[.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const yes = /^(?:yes|yeah|yep|yup|sure|ok(?:ay)?|haan?|han|theek hai|हाँ|हां)(?:,? please)?$/;
  const proceed =
    /^(?:(?:yes|yeah|yep|sure|ok(?:ay)?|haan?|han)[, ]+)?(?:please )?(?:go ahead|go on|do it|save(?: it| this| these changes)?|proceed|confirm|kar do|kardo|कर दो)(?: please)?$/;
  const no =
    /^(?:no|nope|not yet|cancel(?: it)?|leave it|never mind|don['’]t save(?: it)?|nahi|nahin|mat karo|नहीं)(?:,? thanks)?$/;
  const action =
    yes.test(phrase) || proceed.test(phrase) ? 'confirm' : no.test(phrase) ? 'cancel' : undefined;
  if (!action) return undefined;
  return {
    action,
    clause: parts?.[1] ?? value,
    connector: parts?.[2],
    followUp: parts?.[3],
  } as const;
}

/** A self-contained calculation has no references or qualifiers. The repository
 * still rechecks the exact command without needing a model or a calculator. */
export function crmReply(text: string) {
  const command = crmCommand(text);
  if (!command) return undefined;
  const calculation = command.followUp && standaloneCalculation(command.followUp);
  return { ...command, calculation };
}

/** Only a short hesitation can keep the previous question open without a command.
 * Corrections and topic changes go straight to the normal assistant. */
export function crmHesitation(text: string) {
  return /^(?:maybe|h+m+|not sure|perhaps|wait|hold on|let me think|sounds good|looks good)[.! ]*$/i.test(
    text.trim(),
  );
}

/** Only complete mixed replies need Decisions. Neither a classifier guess nor a
 * provider failure can turn other text into a fresh request to approve an edit. */
export async function agreesWithCrmReply(
  card: string,
  answer: NonNullable<ReturnType<typeof crmReply>>,
  classify: CrmClassifier | undefined,
  signal: AbortSignal,
) {
  if (!answer.followUp || answer.calculation) return true;
  if (!classify) return false;
  const decision = await classify(
    card,
    answer.clause,
    signal,
    answer.followUp,
    answer.connector,
  ).catch(() => {
    signal.throwIfAborted();
    return undefined;
  });
  return decision?.intent === answer.action && decision.additional;
}
