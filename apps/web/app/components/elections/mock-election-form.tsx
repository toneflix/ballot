import type { Schemas } from '@ballot/api-client';
import type { ReactNode } from 'react';
import { Form } from 'react-router';
import { statusLabel } from '../../lib/format';
import { text } from '../../lib/forms';
import { Button } from '../ui/button';
import { Field, Select, TextArea, TextInput } from '../ui/form';

const STAGES = ['open', 'accreditation', 'nomination'] as const;
const MAX_TITLE_LENGTH = 120;
const MAX_VOTERS = 500;
const DEFAULT_VOTERS = 50;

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

interface MockElectionFormProps {
  /** Elections offered as ballots to copy. */
  elections?: Schemas['ElectionSummary'][];
  /** Copies this election's ballot, and starts from its title and number of voters. */
  source?: { election: Schemas['ElectionSummary']; voters: number };
  busy: boolean;
  /** Shown beside the submit button. */
  children?: ReactNode;
}

export function MockElectionForm({ elections = [], source, busy, children }: MockElectionFormProps) {
  const title = source ? `Mock of ${source.election.title}`.slice(0, MAX_TITLE_LENGTH) : 'Mock election';
  const voters = Math.min(source?.voters || DEFAULT_VOTERS, MAX_VOTERS);

  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="mock" />
      {source && <input type="hidden" name="copy_from" value={source.election.id} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Title">
          <TextInput name="title" required maxLength={MAX_TITLE_LENGTH} defaultValue={title} />
        </Field>
        {!source && (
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
        )}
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
          <TextInput name="voters" type="number" required min={1} max={MAX_VOTERS} defaultValue={voters} />
        </Field>
      </div>
      <Field label="Testers" hint="Emails of people who will vote by hand. You are always included.">
        <TextArea name="testers" rows={2} placeholder="ada@example.com, bayo@example.com" />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          Create mock election
        </Button>
        {children}
      </div>
    </Form>
  );
}
