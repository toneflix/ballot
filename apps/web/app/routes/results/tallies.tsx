import type { Schemas } from '@ballot/api-client';
import { Card } from '../../components/ui/card';
import { initials } from '../../lib/format';

interface Row {
  id: string | null;
  name: string;
  count: number;
}

function officeRows(office: Schemas['BallotDefinition']['offices'][number], tallies: Schemas['TallyRow'][]): Row[] {
  const countOf = (candidateId: string | null) =>
    tallies.find((row) => row.office_id === office.id && row.candidate_id === candidateId)?.count ?? 0;
  const candidates = office.candidates
    .map((candidate) => ({ id: candidate.id, name: candidate.name, count: countOf(candidate.id) }))
    .sort((a, b) => b.count - a.count);

  return office.allow_abstain ? [...candidates, { id: null, name: 'Abstained', count: countOf(null) }] : candidates;
}

/** One card per office with a bar per candidate, leader first and abstentions last. */
export function OfficeTallies({
  definition,
  tallies,
}: {
  definition: Schemas['BallotDefinition'];
  tallies: Schemas['TallyRow'][];
}) {
  const offices = [...definition.offices].sort((a, b) => a.position - b.position);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {offices.map((office) => {
        const rows = officeRows(office, tallies);
        const total = rows.reduce((sum, row) => sum + row.count, 0);
        const lead = rows[0]?.id && rows[0].count > 0 ? rows[0].id : null;

        return (
          <Card key={office.id} className="p-5">
            <h2 className="mb-3 text-sm font-semibold">{office.title}</h2>
            <ul className="space-y-3.5">
              {rows.map((row) => {
                const share = total ? Math.round((row.count / total) * 100) : 0;
                const leading = row.id !== null && row.id === lead;

                return (
                  <li key={row.id ?? 'abstain'} className="flex items-center gap-3">
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                        leading ? 'bg-accent-strong text-white' : 'bg-canvas text-muted'
                      }`}
                    >
                      {row.id ? initials(row.name) : '–'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2 text-[13px]">
                        <span className={`truncate ${leading ? 'font-semibold' : row.id ? '' : 'text-muted'}`}>
                          {row.name}
                        </span>
                        <span className={row.id ? 'font-medium' : 'text-muted'}>
                          {row.count.toLocaleString()} · {share}%
                        </span>
                      </span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-canvas">
                        <span
                          className={`block h-full rounded-full ${leading ? 'bg-accent' : 'bg-graphite-300'}`}
                          style={{ width: `${share}%` }}
                        />
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
