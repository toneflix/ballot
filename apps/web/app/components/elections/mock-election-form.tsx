import type { Schemas } from '@ballot/api-client';
import { Form } from 'react-router';
import { statusLabel } from '../../lib/format';
import { text } from '../../lib/forms';
import { Button } from '../ui/button';
import { Field, Select, TextArea, TextInput } from '../ui/form';

const STAGES = ['open', 'accreditation', 'nomination'] as const;

/** Reads the submitted form as the API's new mock election. */
export function mockElectionFrom(form: FormData): Schemas['NewMockElection'] {
  return {
    title: text(form, 'title') ?? '',
    stage: STAGES.find((stage) => stage === form.get('stage')) ?? 'open',
    voters: Number(form.get('voters')),
    tester_emails: (text(form, 'testers') ?? '').split(/[\s,;]+/).filter(Boolean),
    copy_from: text(form, 'copy_from'),
  };
}

export function MockElectionForm({ elections, busy }: { elections: Schemas['ElectionSummary'][]; busy: boolean }) {
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="mock" />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Title">
          <TextInput name="title" required maxLength={120} defaultValue="Mock election" />
        </Field>
        <Field label="Ballot">
          <Select name="copy_from" defaultValue="">
            <option value="">Sample offices and candidates</option>
            {elections.map((election) => (
              <option key={election.id} value={election.id}>
                Copy of {election.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Start at">
          <Select name="stage" defaultValue="open">
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {statusLabel(stage)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Simulated voters" hint="Up to 500. They stay out of the voter registry.">
          <TextInput name="voters" type="number" required min={1} max={500} defaultValue={50} />
        </Field>
      </div>
      <Field label="Testers" hint="Emails of people who will vote by hand. You are always included.">
        <TextArea name="testers" rows={2} placeholder="ada@example.com, bayo@example.com" />
      </Field>
      <Button type="submit" disabled={busy} className="self-start">
        Create mock election
      </Button>
    </Form>
  );
}
