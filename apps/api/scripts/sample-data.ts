/**
 * Sample data for local development and tests: two workspaces, two elections and one user per role.
 * Workspaces, elections and users are marked sample = 1 so they can be cleared before the pilot. Statements skip rows that exist.
 */

type Row = Record<string, string | number | null>;

const NOW = '2026-12-18T00:00:00.000Z';
export const sampleId = (n: number) => `0193f000-0000-7000-8000-${n.toString().padStart(12, '0')}`;

export const SAMPLE_WORKSPACES = {
  ochs: sampleId(101),
  demo: sampleId(102),
};

export const SAMPLE_ELECTIONS = {
  exco: sampleId(201),
  test: sampleId(202),
};

const workspaces: Row[] = [
  { id: SAMPLE_WORKSPACES.ochs, slug: 'ochs2010-alumni', name: 'OCHS2010 Alumni', country: 'NG', phone_region: 'NG' },
  { id: SAMPLE_WORKSPACES.demo, slug: 'demo', name: 'Demo Workspace', country: 'NG', phone_region: 'NG' },
].map((row) => ({ ...row, sample: 1, created_at: NOW }));

const elections: Row[] = [
  { id: SAMPLE_ELECTIONS.exco, workspace_id: SAMPLE_WORKSPACES.ochs, title: '2026 exco election', status: 'draft' },
  { id: SAMPLE_ELECTIONS.test, workspace_id: SAMPLE_WORKSPACES.ochs, title: 'Test election', status: 'draft' },
].map((row) => ({ ...row, opens_at: null, closes_at: null, sample: 1, created_at: NOW }));

export const SAMPLE_PEOPLE: Array<{
  email: string;
  name: string;
  role: string;
  scope: 'system' | 'workspace' | 'election';
}> = [
  { email: 'admin@ballot.test', name: 'System Admin', role: 'super_admin', scope: 'system' },
  { email: 'support@ballot.test', name: 'Support Desk', role: 'support', scope: 'system' },
  { email: 'owner@ochs2010.test', name: 'Sample Owner', role: 'owner', scope: 'workspace' },
  { email: 'admin@ochs2010.test', name: 'Sample Admin', role: 'admin', scope: 'workspace' },
  { email: 'registrar@ochs2010.test', name: 'Sample Registrar', role: 'registrar', scope: 'workspace' },
  { email: 'manager@ochs2010.test', name: 'Sample Manager', role: 'election_manager', scope: 'election' },
  { email: 'umpire1@ochs2010.test', name: 'Sample Umpire 1', role: 'umpire', scope: 'election' },
  { email: 'umpire2@ochs2010.test', name: 'Sample Umpire 2', role: 'umpire', scope: 'election' },
  { email: 'officer@ochs2010.test', name: 'Sample Officer', role: 'accreditation_officer', scope: 'election' },
  { email: 'observer@ochs2010.test', name: 'Sample Observer', role: 'observer', scope: 'election' },
];

const scopeIds = { system: null, workspace: SAMPLE_WORKSPACES.ochs, election: SAMPLE_ELECTIONS.exco };

const users: Row[] = SAMPLE_PEOPLE.map((person, index) => ({
  id: sampleId(301 + index),
  email: person.email,
  name: person.name,
  sample: 1,
  created_at: NOW,
}));

const assignments: Row[] = SAMPLE_PEOPLE.map((person, index) => ({
  id: sampleId(401 + index),
  user_id: sampleId(301 + index),
  role: person.role,
  scope_type: person.scope,
  scope_id: scopeIds[person.scope],
  granted_by: null,
  created_at: NOW,
}));

const literal = (value: string | number | null) =>
  value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value.replaceAll("'", "''")}'`;

const insert = (table: string, rows: Row[]) =>
  rows.map((row) => {
    const columns = Object.keys(row);
    const values = columns.map((column) => literal(row[column] ?? null));

    return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values.join(', ')}) ON CONFLICT DO NOTHING;`;
  });

export function sampleDataSql(): string[] {
  return [
    ...insert('workspaces', workspaces),
    ...insert('elections', elections),
    ...insert('users', users),
    ...insert('role_assignments', assignments),
  ];
}
