import type { Schemas } from '@ballot/api-client';
import { OfficeTallies } from '../../routes/results/tallies';

const DEFINITION: Schemas['BallotDefinition'] = {
  offices: [
    {
      id: 'president',
      title: 'President',
      seats: 1,
      allow_abstain: true,
      position: 0,
      candidates: [
        { id: 'umeh', name: 'Ngozi Umeh' },
        { id: 'alabi', name: 'Femi Alabi' },
      ],
    },
    {
      id: 'treasurer',
      title: 'Treasurer',
      seats: 1,
      allow_abstain: true,
      position: 1,
      candidates: [
        { id: 'sani', name: 'Halima Sani' },
        { id: 'cole', name: 'Bisi Cole' },
      ],
    },
  ],
};

const TALLIES: Schemas['TallyRow'][] = [
  { office_id: 'president', candidate_id: 'umeh', count: 96 },
  { office_id: 'president', candidate_id: 'alabi', count: 71 },
  { office_id: 'president', candidate_id: null, count: 9 },
  { office_id: 'treasurer', candidate_id: 'sani', count: 88 },
  { office_id: 'treasurer', candidate_id: 'cole', count: 74 },
  { office_id: 'treasurer', candidate_id: null, count: 14 },
];

/** The results page's own tally cards, filled with example numbers. */
export function ExampleResults() {
  return (
    <figure>
      <OfficeTallies definition={DEFINITION} tallies={TALLIES} />
      <figcaption className="mt-3 text-[12px] text-muted">These names and numbers are made up.</figcaption>
    </figure>
  );
}
