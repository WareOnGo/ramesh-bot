/** Multi-turn confirmed deal edits through the production write service and synthetic CRM. No paid models. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTranscriptFixture } from '../../scripts/lib/transcript-fixture.js';
import { validateTranscriptCatalogue } from '../../evals/lib/transcript-trial.js';
import { REQUIREMENT_CASES } from '../../evals/requirement-cases.js';
import { REQUIREMENT_DEAL_ID } from '../../scripts/lib/requirement-fixture.js';
import { contextWriteDescriptor } from '../../src/modules/context-engine/write-contract.js';
import type { ContextToolDefinition } from '../../src/modules/context-engine/context.types.js';
import { crmRequirementResultText } from '../../src/modules/writes/crm-requirement-presentation.js';
import { CRM_REASK, type CrmClassifier } from '../../src/modules/writes/crm-confirmation.js';
import { crmClassifier } from '../../src/infrastructure/openai/crm-decision.js';
import { standaloneCalculation } from '../../src/modules/assistant/calculator.js';
import { AssistantService } from '../../src/modules/assistant/assistant.service.js';
import { getWriteDelivery } from '../../src/modules/messaging/delivery-evidence.js';
import type { WriteOperation } from '../../src/modules/writes/write.types.js';

const signal = () => AbortSignal.timeout(5000);
const catalogue = JSON.parse(
  readFileSync(new URL('../fixtures/requirement-tool-catalogue.json', import.meta.url), 'utf8'),
) as ContextToolDefinition[];
const update = catalogue.find((tool) => tool.name === 'update_crm_requirement')!;

function chat(classifyCrm?: CrmClassifier) {
  let clock = Date.parse('2026-10-06T09:00:00Z');
  const fixture = createTranscriptFixture('requirements', () => clock, { classifyCrm });
  const deal = fixture.requirement!;
  return {
    fixture,
    deal,
    later(minutes: number) {
      clock += minutes * 60_000;
    },
    /** One user request turn: the model resolves the deal and stages the requested change. */
    async ask(text: string, changes: Record<string, unknown>, version = deal.state.deal.updatedAt) {
      const request = fixture.trusted(text);
      assert.equal(await fixture.writes.recover(request, signal()), undefined);
      const run = (await fixture.writes.open(request, signal()))!;
      const result = (await run.execute(
        'update_crm_requirement',
        JSON.stringify({
          id: REQUIREMENT_DEAL_ID,
          expected_updated_at: version,
          changes,
          _source_message_ids: [request.commandMessages![0]!.id],
        }),
        signal(),
      )) as Record<string, unknown>;
      const reply = await run.finalize(signal());
      if (reply) fixture.recordCrmReply(request, reply.text, reply.delivery);
      return { run, result, reply: reply?.text };
    },
    async say(text: string) {
      const trusted = fixture.trusted(text);
      const reply = await fixture.writes.recover(trusted, signal());
      if (reply) fixture.recordCrmReply(trusted, reply.text, reply.delivery);
      return reply?.text;
    },
  };
}

test('the model never sees or supplies the preview hash', async () => {
  const { fixture } = chat();
  const run = (await fixture.writes.open(fixture.trusted('Change the budget'), signal()))!;
  const tool = run.tools.find((item) => item.name === 'update_crm_requirement')!;
  const properties = tool.inputSchema.properties as Record<string, unknown>;
  assert.ok(
    !('preview_hash' in properties) &&
      !('operation_id' in properties) &&
      !('raw_text' in properties),
  );
  assert.deepEqual([...(tool.inputSchema.required as string[])].sort(), [
    'changes',
    'expected_updated_at',
    'id',
  ]);
  assert.ok('_source_message_ids' in properties);
  assert.match(tool.description ?? '', /Stages a proposal requiring a later typed confirmation/);
  const request = fixture.trusted('Change the budget to 22');
  const smuggled = (await run.execute(
    'update_crm_requirement',
    JSON.stringify({
      id: REQUIREMENT_DEAL_ID,
      expected_updated_at: '2026-10-06T08:00:00.000Z',
      changes: { budget: '22' },
      preview_hash: 'a'.repeat(64),
      _source_message_ids: [request.commandMessages![0]!.id],
    }),
    signal(),
  )) as Record<string, unknown>;
  assert.equal(smuggled.code, 'WRITE_ARGUMENTS_INVALID');
});

test('request, then confirm on the next turn: the card is the server diff and the save adds one note', async () => {
  const c = chat();
  const asked = await c.ask('Change the budget to 22 rs/sqft per month and move it to site visit', {
    budget: '22 rs/sqft per month',
    stage: 'SITE_VISIT',
  });
  assert.equal(asked.result.status, 'draft_not_executed');
  assert.match(asked.reply!, /Should I save these changes\? Reply yes or no by .* \(IST\)\./);
  assert.doesNotMatch(asked.reply!, /(?:confirm|cancel) [A-F0-9]{8}/i);
  assert.equal(
    asked.reply!.split('\n\nShould I save these changes?')[0],
    [
      '*Update Fixture Acme Storage*',
      '• Budget: 20 rs/sqft per month → 22 rs/sqft per month',
      '• Stage: RFQ received → Site visit',
      '',
      'A note recording this change will be added to the deal.',
    ].join('\n'),
  );
  assert.doesNotMatch(asked.reply!, /preview_hash|expected_updated_at|[a-f0-9]{64}/);
  assert.equal(c.deal.state.saves, 0);
  // The preview read used only the model's arguments, never application-owned ones.
  const previewed = c.fixture.state.reads.filter(
    (read) => read.tool === 'preview_crm_requirement_update',
  );
  assert.equal(previewed.length, 1);
  assert.deepEqual(Object.keys(previewed[0]!.args).sort(), [
    'changes',
    'expected_updated_at',
    'id',
  ]);

  c.later(5);
  const saved = await c.say('yeah');
  assert.equal(
    saved,
    [
      'Saved the changes to Fixture Acme Storage:',
      '• Budget: 20 rs/sqft per month → 22 rs/sqft per month',
      '• Stage: RFQ received → Site visit',
      '',
      'A note recording this change was added to the deal.',
    ].join('\n'),
  );
  assert.equal(c.deal.state.saves, 1);
  assert.deepEqual(c.deal.state.logs, [
    {
      title: 'Updated via Ramesh: budget, stage',
      body: 'Budget changed from 20 rs/sqft per month to 22 rs/sqft per month.\nStage moved from RFQ received to Site visit.',
    },
  ]);
});

test('cancel on the next turn saves nothing, and later assent has no effect', async () => {
  const c = chat();
  await c.ask('Set priority to 4', { priority: 4 });
  assert.match((await c.say('no'))!, /cancelled/i);
  await c.say('yeah');
  assert.equal(c.deal.state.saves, 0);
  assert.equal(c.deal.state.deal.priority, null);
});

test('a revised request replaces the plan: only the new proposal saves', async () => {
  const c = chat();
  const first = await c.ask('Budget is 22 now', { budget: '22 rs/sqft per month' });
  c.later(2);
  const revised = await c.ask('Sorry, make that 23', { budget: '23 rs/sqft per month' });
  assert.notEqual(first.reply, revised.reply);
  assert.match(revised.reply!, /• Budget: 20 rs\/sqft per month → 23 rs\/sqft per month/);
  assert.match((await c.say('go on'))!, /^Saved the changes/);
  assert.equal(await c.say('yes'), undefined);
  assert.equal(c.deal.state.deal.budget, '23 rs/sqft per month');
  assert.equal(c.deal.state.saves, 1);
});

test('a duplicate confirmation does not save twice', async () => {
  const c = chat();
  await c.ask('Follow up on 15 October', { next_follow_up: '2026-10-15' });
  const first = await c.say('yeah');
  const again = await c.say('yeah');
  assert.match(first!, /• Next follow-up: \(empty\) → 15 Oct 2026/);
  assert.equal(again, undefined);
  assert.equal(c.deal.state.saves, 1);
  assert.equal(c.deal.state.logs.length, 1);
});

test('a CRM edit between proposal and confirmation blocks the save; the next request starts from the new value', async () => {
  const c = chat();
  await c.ask('Budget 22', { budget: '22 rs/sqft per month' });
  c.later(30);
  c.deal.editInCrm({ budget: '21 rs/sqft per month' });
  assert.match(
    (await c.say('yeah'))!,
    /^Nothing was saved: the deal changed after I showed you that preview/,
  );
  assert.equal(c.deal.state.deal.budget, '21 rs/sqft per month');
  const again = await c.ask('Budget 22', { budget: '22 rs/sqft per month' });
  assert.match(again.reply!, /• Budget: 21 rs\/sqft per month → 22 rs\/sqft per month/);
  await c.say('yes');
  assert.equal(c.deal.state.saves, 1);
});

test('losing access while a proposal waits stops the save without suggesting a retry', async () => {
  const c = chat();
  await c.ask('Move to negotiation', { stage: 'NEGOTIATION' });
  c.deal.state.editable = false;
  const reply = await c.say('yeah');
  assert.match(reply!, /^Nothing was saved: you can no longer edit this deal/);
  assert.doesNotMatch(reply!, /retry/);
  assert.equal(c.deal.state.saves, 0);
});

test('nothing is staged when the deal already matches, and an ambiguous assignee needs a clarifying turn', async () => {
  const c = chat();
  const same = await c.ask('City is Bengaluru', { city: 'Bengaluru' });
  assert.equal(same.result.code, 'WRITE_PREVIEW_NO_CHANGE');
  assert.equal(same.result.message, 'Nothing would change: the deal already has these values.');
  assert.equal(same.reply, undefined);
  const ambiguous = await c.ask('Add Alex as secondary', { secondary_assignee: 'Alex' });
  assert.equal(ambiguous.result.ok, false);
  assert.equal(ambiguous.result.code, 'CRM_ASSIGNEE_AMBIGUOUS');
  assert.equal(ambiguous.reply, undefined);
  const clarified = await c.ask('Alex Test', { secondary_assignee: 'alex.test@example.com' });
  assert.match(clarified.reply!, /• Secondary assignee: \(empty\) → Alex Test/);
  await c.say('yes');
  assert.equal(c.deal.state.deal.secondaryAssigneeUserId, 'Alex Test');
});

test('a stale version from an earlier read is refused at preview time', async () => {
  const c = chat();
  const old = c.deal.state.deal.updatedAt;
  await c.ask('Priority 2', { priority: 2 });
  await c.say('yes');
  const stale = await c.ask('City Pune', { city: 'Pune' }, old);
  assert.equal(stale.result.code, 'CRM_REQUIREMENT_VERSION_CONFLICT');
  assert.equal(stale.reply, undefined);
});

test('the preview contract is admitted only for confirmation tools with a required hidden hash', () => {
  assert.equal(contextWriteDescriptor(update), true);
  const meta = (change: Record<string, unknown>) => ({
    ...update,
    _meta: {
      ...update._meta,
      'wareongo/context-write-v1': {
        ...(update._meta!['wareongo/context-write-v1'] as object),
        ...change,
      },
    },
  });
  assert.equal(contextWriteDescriptor(meta({ executionMode: 'direct_request' })), false);
  assert.equal(
    contextWriteDescriptor(
      meta({
        preview: {
          tool: 'update_crm_requirement',
          hashArgument: 'preview_hash',
          textField: 'confirmation_text',
        },
      }),
    ),
    false,
  );
  assert.equal(
    contextWriteDescriptor(
      meta({
        preview: {
          tool: 'preview_crm_requirement_update',
          hashArgument: 'raw_text',
          textField: 'confirmation_text',
        },
      }),
    ),
    false,
  );
  assert.equal(
    contextWriteDescriptor(
      meta({
        preview: {
          tool: 'preview_crm_requirement_update',
          hashArgument: 'missing',
          textField: 'confirmation_text',
        },
      }),
    ),
    false,
  );
});

test('a saved edit whose note could not be added asks for a manual note', () => {
  const operation = {
    state: 'SUCCEEDED',
    hasUncertainAttempt: false,
    payload: { toolName: 'update_crm_requirement' },
    result: {
      operation_id: 'x',
      outcome: 'updated',
      code: 'CRM_REQUIREMENT_UPDATED',
      message: 'Saved.',
      data: {
        name: 'Fixture Acme Storage',
        change_log: 'pending',
        changes: [{ field: 'budget', label: 'Budget', before: null, after: '22' }],
      },
    },
  } as unknown as WriteOperation;
  assert.equal(
    crmRequirementResultText(operation),
    'Saved the changes to Fixture Acme Storage:\n• Budget: (empty) → 22\n\nI couldn’t add the change-log note to the deal, so please add a short note in CRM describing this change.',
  );
  const malformed = {
    ...operation,
    result: { ...operation.result!, data: { changes: [{ label: 'Budget' }] } },
  } as WriteOperation;
  assert.equal(crmRequirementResultText(malformed), undefined);
});

test('the requirement eval catalogue builds for both tool-loading modes before any paid request', async () => {
  for (const loading of ['eager', 'deferred'] as const)
    assert.ok((await validateTranscriptCatalogue('requirements', loading)).length);
  for (const scenario of REQUIREMENT_CASES) {
    const turns = scenario.turns.length;
    assert.equal(scenario.requirement.saves.length, turns, scenario.id);
    assert.equal(scenario.requirement.proposal.length, turns, scenario.id);
    assert.equal(scenario.expectations.length, turns, scenario.id);
  }
});

test('plain English and Hinglish confirmations and declines do not require a model call', async () => {
  for (const [save, replies] of [
    [
      true,
      ['yes', 'Yeah!', 'go on', 'Yeah, go ahead.', 'OK', 'haan kar do', 'हाँ', 'sure', 'confirm'],
    ],
    [false, ['no', 'Nope', 'Cancel', 'leave it', 'nahi', 'No thanks!']],
  ] as const) {
    for (const text of replies) {
      const c = chat(async () => assert.fail('unexpected classifier request'));
      await c.ask('Set priority to 3', { priority: 3 });
      const reply = await c.say(text);
      assert.match(reply!, save ? /^Saved/ : /cancelled/i, text);
      assert.equal(c.deal.state.saves, save ? 1 : 0, text);
      assert.equal(c.deal.state.logs.length, c.deal.state.saves);
    }
  }
});

test('unrelated messages, questions and conditional assent hand off without authorizing the proposal', async () => {
  for (const [text, intent] of [
    ['Show my tasks', 'unrelated'],
    ['What was the budget?', 'clarify'],
    ['Yeah, but change it to 3', 'modify'],
    ['Actually make it 16 October', 'uncertain'],
    ['Yes only if the client confirms', 'uncertain'],
    ['go on?', 'uncertain'],
    ['Yeah, what is the previous value?', 'clarify'],
    ['Yeah, also show me the other option first', 'clarify'],
  ] as const) {
    const c = chat(async () => ({ intent, additional: false }));
    await c.ask('Set priority to 4', { priority: 4 });
    assert.equal(await c.say(text), undefined, text);
    assert.equal(await c.say('yes'), undefined);
    assert.equal(c.deal.state.saves, 0);
  }
});

test('classification cannot authorize a correction, untrusted source, expired proposal or multiple messages', async () => {
  let calls = 0;
  const c = chat(async () => {
    calls++;
    return { intent: 'confirm', additional: true };
  });
  await c.ask('Set priority to 4', { priority: 4 });
  await c.say('Yes, also show me the changes but wait before saving');
  assert.equal(c.deal.state.saves, 0);
  assert.equal(calls, 0);
  await c.ask('Set priority to 5', { priority: 5 });
  await c.fixture.writes.recover(c.fixture.trusted('yeah', true), signal());
  await c.ask('Set priority to 2', { priority: 2 });
  const a = c.fixture.trusted('wait'),
    b = c.fixture.trusted('yeah');
  await c.fixture.writes.recover(
    { ...b, commandMessages: [...a.commandMessages!, ...b.commandMessages!] },
    signal(),
  );
  await c.ask('Set priority to 1', { priority: 1 });
  c.later(61);
  assert.match((await c.say('go on'))!, /expired/);
  assert.equal(calls, 0);
  assert.equal(c.deal.state.saves, 0);
});

test('unclear, conflicting and unavailable decisions leave the preview untouched', async () => {
  for (const classify of [
    async () => ({ intent: 'uncertain', additional: false }) as const,
    async () => ({ intent: 'cancel', additional: true }) as const,
    async () => ({ intent: 'confirm', additional: false }) as const,
    async () => {
      throw new Error('provider unavailable');
    },
  ]) {
    const c = chat(classify);
    await c.ask('Move to negotiation', { stage: 'NEGOTIATION' });
    assert.equal(await c.say('Yeah, also show my tasks'), CRM_REASK);
    assert.equal(c.deal.state.saves, 0);
  }
});

test('real Decisions SDK sends separated clauses and rejects ambiguity, refusal and malformed output', async () => {
  for (const [confidence, probability, expected] of [
    [0.98, 0.99, 'confirm'],
    [0.65, 0.91, 'confirm'],
    [0.65, 0.82, 'uncertain'],
    ['1', 1, 'uncertain'],
    [1, '1', 'uncertain'],
    [0.15, 1, 'uncertain'],
    [1, 0.5, 'uncertain'],
    [1, 4, 'uncertain'],
    [null, 1, 'uncertain'],
  ] as const) {
    const classify = crmClassifier({ apiKey: 'synthetic' }, async (url, init) => {
      assert.equal(String(url), 'https://api.openai.com/v1/decisions');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, 'gpt-6-luna');
      assert.deepEqual(
        body.questions.map((q: { type: string }) => q.type),
        ['choice', 'predicate'],
      );
      assert.deepEqual(JSON.parse(body.input[1].content), {
        reply: 'Yeah',
        followUp: 'show my tasks',
      });
      assert.doesNotMatch(String(init?.body), /raw_text|preview_hash|operation_id|phoneE164/);
      return Response.json({
        model: body.model,
        answers: [
          confidence === null
            ? { type: 'refusal', name: 'intent' }
            : { type: 'choice', name: 'intent', choice: 'confirm', confidence },
          { type: 'predicate', name: 'additional', probability },
        ],
      });
    });
    const response = await classify('Save changes?', 'Yeah', signal(), 'show my tasks');
    assert.equal(response.intent, expected);
  }
});

test('mixed replies preserve the audited outcome even when the separate answer fails', async () => {
  for (const fail of [false, true]) {
    for (const action of ['confirm', 'cancel', 'uncertain'] as const) {
      const c = chat(async (card, clause, _signal, followUp) => {
        assert.match(card, /Priority/);
        assert.equal(clause, action === 'cancel' ? 'No' : 'Yeah');
        assert.equal(followUp, 'what is the capital of Kerala?');
        return { intent: action, additional: true };
      });
      await c.ask('Priority 4', { priority: 4 });
      const assistant = new AssistantService(
        { model: 'fake', timeoutMs: 5000 },
        {
          async complete(request) {
            assert.doesNotMatch(JSON.stringify(request.messages), /Yeah|No, also|Priority/);
            if (fail) throw new Error('synthetic failure');
            return { text: 'Thiruvananthapuram', inputTokens: 3, outputTokens: 1 };
          },
        },
        undefined,
        undefined,
        undefined,
        undefined,
        { businessWrites: c.fixture.writes },
      );
      const text = (action === 'cancel' ? 'No' : 'Yeah') + ', also what is the capital of Kerala?';
      const trusted = c.fixture.trusted(text);
      const result = await assistant.prepare(
        {
          text,
          chatId: trusted.key.remoteJid!,
          messageId: 'reply',
          sentAtMs: Date.now(),
          isGroup: false,
          fromMe: false,
          mentionsBot: false,
        },
        signal(),
        trusted,
      );
      if (action === 'uncertain') {
        assert.ok(result.text.endsWith(CRM_REASK));
        assert.ok(
          result.trace.events?.some((event) => event.code === 'CRM_CONFIRMATION_UNCERTAIN'),
        );
      } else assert.match(result.text, action === 'confirm' ? /^Saved/ : /cancelled/i);
      assert.match(result.text, fail ? /separate request/ : /Thiruvananthapuram/);
      const delivery = getWriteDelivery(result.businessEvidence);
      assert.equal(delivery?.operations.length, 1);
      assert.equal(delivery?.runId, trusted.runId);
      assert.equal(c.deal.state.saves, action === 'confirm' ? 1 : 0);
    }
  }
});
