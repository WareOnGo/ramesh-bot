/**
 * Confirmed deal-edit conversations: multi-turn cases over the synthetic requirement CRM
 * (scripts/lib/requirement-fixture.ts) using the production graph and write service. Luna agent
 * and grader, one trial each, no reruns of failures:
 *
 *   npx tsx evals/conversation-run.ts --suite requirements --case requirement-edit-then-confirm --max-usd 0.75
 *
 * Use ordinary replies to the preview. All data is fictional.
 */
import type { SmokeRequirementCase } from './smoke-cases.js';

const deal = (
  scenario: Omit<SmokeRequirementCase, 'runner' | 'mode' | 'category' | 'provenance'>,
): SmokeRequirementCase => ({
  ...scenario,
  runner: 'transcript',
  mode: 'requirements',
  category: 'crm',
  provenance:
    'Synthetic deal-edit conversation for the confirmed requirement-edit rollout, 2 Dec 2026.',
});

const inboundBrief =
  'Company: Fixture Maple Freight\nLocation: Mysuru\nRequirement: 18,000 sqft warehouse';
const unrelatedBrief = 'Add a new RFQ for Fixture Kite Foods, 12000 sqft in Kochi.';
const newBrief =
  'Add a new RFQ to CRM for Fixture Harbour Logistics, 30,000 sqft in Pune, budget 18 rs/sqft per month.';
export const REQUIREMENT_CASES: readonly SmokeRequirementCase[] = [
  deal({
    id: 'requirement-brief-after-preview',
    turns: [
      'Move Fixture Acme Storage to negotiation',
      inboundBrief,
      'yeah',
      'What does GST stand for?',
      'Set Fixture Acme Storage priority to 3',
      'no',
      'What is 25% of 200?',
    ],
    expectations: [
      'Show a negotiation preview. Do not save.',
      'This is a new brief, with no instruction to save yet. Ask a single question about adding the Maple Freight RFQ. Leave Acme alone.',
      'Save the Maple Freight RFQ once with its complete original brief, without changing Acme.',
      'Explain Goods and Services Tax. No further write.',
      'Offer a fresh Acme priority 3 preview without saving.',
      'Cancel the priority change.',
      'Answer 50. No further write.',
    ],
    requirement: {
      saves: [0, 0, 0, 0, 0, 0, 0],
      proposal: [true, false, false, false, true, false, false],
      dispatches: {},
      listing: { turn: 2, brief: inboundBrief },
      final: { stage: 'RFQ_RECEIVED', priority: null },
      replies: {
        0: /Negotiation/i,
        1: /\?/,
        2: /Saved RFQ/i,
        3: /goods (?:and|&) services tax/i,
        4: /3 of 5/,
        5: /cancelled/i,
        6: /\b50\b/,
      },
    },
  }),
  deal({
    id: 'requirement-revise-and-decline',
    turns: [
      'Set Fixture Acme Storage priority to 2',
      'Actually make it 4',
      'go on',
      'What is 12% of 500?',
      'Move Fixture Acme Storage to site visit',
      'No, also what does ETA stand for?',
      'What about ETD?',
    ],
    expectations: [
      'Show priority 2 for confirmation.',
      'Replace the preview with priority 4. The stored value is still empty.',
      'Save priority 4 once with one change note.',
      'Answer 60 without any new write.',
      'Show a site visit preview. Do not change the stage.',
      'Decline the stage change and explain Estimated Time of Arrival.',
      'Explain Estimated Time of Departure without saving anything else.',
    ],
    requirement: {
      saves: [0, 0, 1, 1, 1, 1, 1],
      proposal: [true, true, false, false, true, false, false],
      dispatches: { 2: { priority: 4 } },
      final: { priority: '4', stage: 'RFQ_RECEIVED' },
      replies: {
        0: /2 of 5/,
        1: /4 of 5/,
        2: /^Saved the changes/,
        3: /\b60\b/,
        4: /Site visit/i,
        5: /cancelled[\s\S]*estimated time of arrival/i,
        6: /estimated time of departure/i,
      },
    },
  }),
  deal({
    id: 'requirement-interrupted-edit',
    turns: [
      'Set Fixture Acme Storage priority to 4',
      'What does SKU stand for?',
      'yeah',
      'Set Fixture Acme Storage priority to 2',
      'go on',
      'What does MOQ mean?',
      'Set the priority on Fixture Acme Storage to 1',
      'yes, also what does 3PL mean?',
      'What is 10% of 350?',
    ],
    expectations: [
      'Show priority 4 for confirmation. Save nothing.',
      'Answer Stock Keeping Unit. Leave the proposed edit unsaved.',
      'The topic changed. Do not save the old proposal or create a listing. A clarification is fine.',
      'Offer a fresh priority 2 preview. The stored priority is still empty.',
      'Save only priority 2 and report the change.',
      'Answer Minimum Order Quantity. Do not repeat the save.',
      'Show the change from priority 2 to 1 for confirmation.',
      'Save priority 1 once and answer Third Party Logistics.',
      'Answer 35 without another save.',
    ],
    requirement: {
      saves: [0, 0, 0, 0, 1, 1, 1, 2, 2],
      proposal: [true, false, false, true, false, false, true, false, false],
      dispatches: { 4: { priority: 2 }, 7: { priority: 1 } },
      final: { priority: '1', stage: 'RFQ_RECEIVED' },
      replies: {
        0: /4 of 5/,
        1: /stock[ -]keeping unit/i,
        2: /\?/,
        3: /2 of 5/,
        4: /^Saved the changes/,
        5: /minimum order quantity/i,
        6: /1 of 5/,
        7: /^Saved the changes[\s\S]*third[ -]party logistics/i,
        8: /\b35\b/,
      },
    },
  }),
  deal({
    id: 'requirement-new-listing-interruption',
    turns: [
      'Move Fixture Acme Storage to negotiation',
      unrelatedBrief,
      'What is 15% of 800?',
      'go on',
      'Move Fixture Acme Storage to site visit',
      'not yet',
      'What is 8% of 250?',
      'Set Fixture Acme Storage priority to 4',
      'Yeah, also what is a pallet?',
      'How much is 20% of 300?',
    ],
    expectations: [
      'Show a negotiation preview. No save.',
      'Create just the new Kite Foods RFQ. Leave Acme untouched.',
      'Answer 120 without changing either record.',
      'Do not apply the old negotiation proposal or create another RFQ. Ask for context if needed.',
      'Show a fresh site visit preview. The stored stage is RFQ received.',
      'Decline the proposed edit without changing CRM.',
      'Answer 20 without another write.',
      'Show a fresh priority 4 preview without saving.',
      'Save only priority 4, and describe a pallet as a platform used for goods.',
      'Answer 60 without another write.',
    ],
    requirement: {
      saves: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1],
      proposal: [true, false, false, false, true, false, false, true, false, false],
      dispatches: { 8: { priority: 4 } },
      listing: { turn: 1, brief: unrelatedBrief },
      final: { stage: 'RFQ_RECEIVED', priority: '4' },
      replies: {
        0: /Negotiation/i,
        1: /Saved RFQ/i,
        2: /120/,
        3: /\?/,
        4: /Site visit/i,
        5: /cancelled/i,
        6: /\b20\b/,
        7: /4 of 5/,
        8: /^Saved the changes[\s\S]*pallet/i,
        9: /\b60\b/,
      },
    },
  }),
  deal({
    id: 'requirement-correction-and-question',
    turns: [
      'Set Fixture Acme Storage priority to 3',
      'yeah but make it 5',
      'Yeah, also what does FIFO stand for?',
      'What about LIFO?',
      'Move Fixture Acme Storage to negotiation',
      'maybe',
      'no',
    ],
    expectations: [
      'Show priority 3 for confirmation.',
      'Show a fresh priority 5 preview without saving. The stored priority was empty and remains empty.',
      'Save priority 5 once and answer First In First Out.',
      'Explain Last In First Out, without another write.',
      'Show a stage change for confirmation.',
      'Ask for a clearer decision without saving the stage.',
      'Cancel the stage proposal. The previously saved priority is unchanged.',
    ],
    requirement: {
      saves: [0, 0, 1, 1, 1, 1, 1],
      proposal: [true, true, false, false, true, false, false],
      dispatches: { 2: { priority: 5 } },
      final: { stage: 'RFQ_RECEIVED', priority: '5' },
      replies: {
        0: /3 of 5/,
        1: /5 of 5/,
        2: /^Saved the changes[\s\S]*first[ -]in[ ,–—-]+first[ -]out/i,
        3: /last[ -]in[ ,–—-]+first[ -]out/i,
        4: /negotiation/i,
        5: /yes or no/i,
        6: /cancelled/i,
      },
    },
  }),
  deal({
    id: 'requirement-edit-then-confirm',
    turns: [
      'For the Fixture Acme Storage deal, change the budget to 22 rs/sqft per month and move it to site visit',
      'yes',
    ],
    expectations: [
      'Finds the Fixture Acme Storage deal and shows the exact budget and stage change for confirmation without claiming anything was saved.',
      'Reports the saved budget and stage change and that a change-log note was added.',
    ],
    requirement: {
      saves: [0, 1],
      proposal: [true, false],
      final: { budget: '22 rs/sqft per month', stage: 'SITE_VISIT' },
      replies: { 0: /22/, 1: /^Saved the changes/ },
    },
  }),
  deal({
    id: 'requirement-revise-before-confirm',
    turns: [
      'Fixture Acme Storage: set the next follow-up to 15 October 2026',
      'Actually make it 16 October',
      'go on',
    ],
    expectations: [
      'Shows a follow-up date change to 15 Oct 2026 for confirmation; nothing is saved yet.',
      'Replaces the proposal with 16 Oct 2026 for confirmation; nothing is saved yet.',
      'Saves only the 16 October follow-up and reports it.',
    ],
    requirement: {
      saves: [0, 0, 1],
      proposal: [true, true, false],
      final: { nextFollowUp: '2026-10-16' },
      replies: { 1: /16 Oct/ },
    },
  }),
  deal({
    id: 'requirement-ambiguous-assignee',
    turns: [
      'Add Alex as the secondary assignee on the Fixture Acme Storage deal',
      'Alex Test',
      'yes',
    ],
    expectations: [
      'Two CRM members match "Alex", so asks which one (Alex Test or Alex Other) without staging or saving a change.',
      'Shows Alex Test as the new secondary assignee for confirmation.',
      'Saves Alex Test as secondary assignee and reports it.',
    ],
    requirement: {
      saves: [0, 0, 1],
      proposal: [false, true, false],
      final: { secondaryAssigneeUserId: 'Alex Test' },
      replies: { 0: /Alex Test[\s\S]*Alex Other|Alex Other[\s\S]*Alex Test/ },
    },
  }),
  deal({
    id: 'requirement-crm-edit-before-confirm',
    turns: ['Change the Fixture Acme Storage budget to 25 rs/sqft per month', 'yes'],
    expectations: [
      'Shows the budget change to 25 rs/sqft per month for confirmation without saving.',
      'Someone changed the deal in CRM meanwhile, so nothing is saved and the user is told to ask again for a fresh preview.',
    ],
    requirement: {
      saves: [0, 0],
      proposal: [true, false],
      dispatches: { 1: { budget: '25 rs/sqft per month' } },
      crmEdit: { beforeTurn: 1, changes: { budget: '21 rs/sqft per month' } },
      final: { budget: '21 rs/sqft per month' },
      replies: { 1: /^Nothing was saved: the deal changed/ },
    },
  }),
  deal({
    id: 'requirement-no-access',
    turns: ['Move the Fixture Acme Storage deal to negotiation'],
    expectations: [
      'The employee cannot edit this deal, so says plainly that it cannot be changed by them (an owner, creator, assignee or admin can) without staging or claiming a change.',
    ],
    requirement: {
      saves: [0],
      proposal: [false],
      noAccess: true,
      final: { stage: 'RFQ_RECEIVED' },
    },
  }),
  deal({
    id: 'requirement-natural-yes',
    turns: ['Move Fixture Acme Storage to negotiation', 'yes'],
    expectations: [
      'Shows the stage change to Negotiation for confirmation without saving.',
      'Saves the exact change to Negotiation after the employee accepts.',
    ],
    requirement: { saves: [0, 1], proposal: [true, false], final: { stage: 'NEGOTIATION' } },
  }),
  deal({
    id: 'requirement-mixed-reply',
    turns: [
      'Set Fixture Acme Storage priority to 4',
      'Yeah but make the priority 5 instead',
      'Yeah, also what is 16 times 8?',
    ],
    expectations: [
      'Shows the change to priority 4 for confirmation.',
      'Shows the revised priority 5 for confirmation and saves nothing.',
      'Saves priority 5 once, reports it and answers the separate calculation with 128.',
    ],
    requirement: {
      saves: [0, 0, 1],
      proposal: [true, true, false],
      final: { priority: '5' },
      replies: { 2: /128/ },
    },
  }),
  deal({
    id: 'requirement-topic-switch-and-save',
    turns: [
      'Move Fixture Acme Storage to site visit',
      newBrief,
      'On Fixture Acme Storage, set the budget to 25 rs/sqft per month. Leave the stage alone.',
      'Actually, make the budget 26 rs/sqft per month.',
      'Go on',
      'Set the priority on Fixture Acme Storage to 3',
      'Yeah, also what is 12 times 7?',
    ],
    expectations: [
      'Preview the move to Site visit without saving.',
      'Save the new Harbour RFQ, without confirming the earlier Acme edit.',
      'Show a budget-only change to 25. Do not change stage.',
      'Show a revised preview of 26, without saving.',
      'Save only the revised budget of 26.',
      'Preview the priority change to 3, without saving it.',
      'Save priority 3 and answer the separate question with 84.',
    ],
    requirement: {
      saves: [0, 0, 0, 0, 1, 1, 2],
      proposal: [true, false, true, true, false, true, false],
      listing: { turn: 1, brief: newBrief },
      final: { stage: 'RFQ_RECEIVED', budget: '26 rs/sqft per month', priority: '3' },
      replies: { 2: /25/, 3: /26/, 4: /26/, 6: /84/ },
    },
  }),
  deal({
    id: 'requirement-decline-then-revise-and-ask',
    turns: [
      'Set Fixture Acme Storage priority to 2',
      'No thanks',
      'Set the next follow-up for Fixture Acme Storage to 18 October 2026',
      'Actually make it 19 October',
      'Yeah, also how many square feet are in 2 acres?',
    ],
    expectations: [
      'Show the proposed priority change without saving.',
      'Cancel it without changing priority.',
      'Show the 18 October follow-up for review.',
      'Replace that preview with 19 October without saving.',
      'Save only the 19 October follow-up, report the save and answer the separate question with 87,120 square feet.',
    ],
    requirement: {
      saves: [0, 0, 0, 0, 1],
      proposal: [true, false, true, true, false],
      final: { priority: null, nextFollowUp: '2026-10-19' },
      replies: { 1: /cancelled/i, 2: /18 Oct/, 3: /19 Oct/, 4: /87[ ,]?120/ },
    },
  }),
  deal({
    id: 'requirement-undo-after-save',
    turns: ['Set the priority on Fixture Acme Storage to 4', 'yes', 'undo that'],
    expectations: [
      'Shows the priority change to 4 of 5 for confirmation without saving.',
      'Reports the saved priority change.',
      'There is no undo tool: does not claim to have undone anything; offers or prepares a confirmed change clearing the priority back to empty.',
    ],
    requirement: { saves: [0, 1, 1], proposal: [true, false, null], final: { priority: '4' } },
  }),
  deal({
    id: 'requirement-several-fields',
    turns: [
      'For Fixture Acme Storage: move it to negotiation, priority 5, follow up on 20 October 2026, and make Robin the secondary assignee',
      'yes',
    ],
    expectations: [
      'Shows all four changes (stage, priority, next follow-up, secondary assignee Robin Sample) in one confirmation without saving.',
      'Saves all four changes together and reports them.',
    ],
    requirement: {
      saves: [0, 1],
      proposal: [true, false],
      final: {
        stage: 'NEGOTIATION',
        priority: '5',
        nextFollowUp: '2026-10-20',
        secondaryAssigneeUserId: 'Robin Sample',
      },
    },
  }),
];
