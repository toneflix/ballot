import { env } from 'cloudflare:workers';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { SAMPLE_ELECTIONS } from '../scripts/sample-data';
import { buildServices } from '../src/container';
import { api, call, signIn } from './helpers';

interface Job {
  id: string;
  status: string;
  total_rows: number;
  counts: { new: number; update: number; duplicate: number; invalid: number; flagged: number };
}

interface Row {
  row_number: number;
  status: string;
  issues: Array<{ code: string }>;
  match_row_number: number | null;
  input: { email?: string };
}

const CSV = [
  'Full Name;E-mail;Phone No;Member ID;House',
  'Fresh Member One;fresh1@example.com;0803 555 0001;OCHS-10-901;Blue',
  'Fresh Member Two;fresh1@example.com;;OCHS-10-902;Green',
  'Bad Row;member2@example;;;Red',
  'Sample Member 1 Updated;member1@example.com;;;Blue',
  'Phone Only;;0803 555 0003;OCHS-10-903;Red',
  'No Contact;;;OCHS-10-904;Red',
].join('\r\n');

/** Runs queued import batches until the job leaves staging or committing. */
async function drain(jobId: string): Promise<void> {
  const services = buildServices(env);
  for (let step = 0; step < 20; step++) {
    const job = await env.DB.prepare('SELECT status, staged_rows, committed_rows FROM import_jobs WHERE id = ?')
      .bind(jobId)
      .first<{ status: string; staged_rows: number; committed_rows: number }>();
    if (job?.status === 'staging') {
      await services.processImportBatch.execute({ jobId, phase: 'stage', offset: job.staged_rows });
    } else if (job?.status === 'committing') {
      await services.processImportBatch.execute({ jobId, phase: 'commit', offset: job.committed_rows });
    } else {
      return;
    }
  }
}

async function upload(token: string, fileName: string, body: BodyInit, election?: string) {
  const query = new URLSearchParams({ file_name: fileName, ...(election ? { election } : {}) });
  const response = await api(`/workspaces/ochs2010-alumni/imports?${query}`, {
    method: 'POST',
    token,
    body,
    headers: { 'Content-Type': 'application/octet-stream' },
  });

  return { status: response.status, body: (await response.json()) as { job: Job } };
}

async function mapAndStage(token: string, jobId: string): Promise<Job> {
  const view = await call<{ preview: { suggested: unknown } }>(`/imports/${jobId}`, token);
  const mapped = await call(`/imports/${jobId}/mapping`, token, {
    method: 'POST',
    body: { mapping: view.body.preview.suggested },
  });
  expect(mapped.status).toBe(202);
  await drain(jobId);

  return (await call<{ job: Job }>(`/imports/${jobId}`, token)).body.job;
}

describe('voter import', () => {
  it('stages a CSV, reports problems, and commits to the registry and voter list', async () => {
    const token = await signIn('registrar@ochs2010.test');
    const before = await call<{ total: number }>('/workspaces/ochs2010-alumni/registry-summary', token);
    const uploaded = await upload(token, 'members.csv', CSV, SAMPLE_ELECTIONS.test);
    expect(uploaded.status).toBe(201);

    const preview = await call<{ preview: { headers: string[]; suggested: { columns: Array<{ target: string }> } } }>(
      `/imports/${uploaded.body.job.id}`,
      token,
    );
    expect(preview.body.preview.suggested.columns.map((column) => column.target)).toEqual([
      'full_name',
      'email',
      'phone',
      'external_ref',
      'attribute',
    ]);

    const job = await mapAndStage(token, uploaded.body.job.id);
    expect(job.status).toBe('review');
    expect(job.counts).toEqual({ new: 3, update: 1, duplicate: 1, invalid: 1, flagged: 3 });

    const rows = await call<{ items: Row[] }>(`/imports/${job.id}/rows`, token);
    const byRow = new Map(rows.body.items.map((row) => [row.row_number, row]));
    expect(byRow.get(3)).toMatchObject({ status: 'duplicate', match_row_number: 2 });
    expect(byRow.get(4)).toMatchObject({ status: 'invalid', input: { email: 'member2@example' } });
    expect(byRow.has(6)).toBe(false);
    expect(byRow.get(7)?.issues.map((issue) => issue.code)).toEqual(['no_contact']);

    const all = await call<{ items: Row[] }>(`/imports/${job.id}/rows?filter=all`, token);
    const reformatted = all.body.items.find((row) => row.row_number === 6);
    expect(reformatted?.issues.map((issue) => issue.code)).toEqual(['phone_reformatted']);

    const fixed = await call<{ row: Row; job: Job }>(`/imports/${job.id}/rows/4`, token, {
      method: 'PATCH',
      body: { fields: { full_name: 'Bad Row', email: 'member2b@example.com' } },
    });
    expect(fixed.body.job.status).toBe('staging');
    await drain(job.id);
    const rechecked = (await call<{ job: Job }>(`/imports/${job.id}`, token)).body.job;
    expect(rechecked.status).toBe('review');
    expect(rechecked.counts.invalid).toBe(0);
    const row4 = await call<{ items: Row[] }>(`/imports/${job.id}/rows?filter=new`, token);
    expect(row4.body.items.find((row) => row.row_number === 4)?.status).toBe('new');

    const keepBoth = await call(`/imports/${job.id}/rows/3`, token, {
      method: 'PATCH',
      body: { resolution: 'keep_both' },
    });
    expect(keepBoth.status).toBe(200);

    const report = await api(`/imports/${job.id}/problems.csv`, { token });
    expect(await report.text()).toContain('"3","Fresh Member Two","fresh1@example.com"');

    expect((await call(`/imports/${job.id}/commit`, token, { method: 'POST' })).status).toBe(202);
    await drain(job.id);
    expect((await call<{ job: Job }>(`/imports/${job.id}`, token)).body.job.status).toBe('committed');

    const summary = await call<{ total: number }>('/workspaces/ochs2010-alumni/registry-summary', token);
    expect(summary.body.total).toBe(before.body.total + 5);

    const updated = await call<{ items: Array<{ full_name: string }> }>(
      '/workspaces/ochs2010-alumni/members?q=member1@example.com',
      token,
    );
    expect(updated.body.items.map((member) => member.full_name)).toEqual(['Sample Member 1 Updated']);

    const view = await call<{ counts: { voters: number } }>(`/elections/${SAMPLE_ELECTIONS.test}`, token);
    expect(view.body.counts.voters).toBe(6);

    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_events WHERE action = 'import.committed'",
    ).first<{
      n: number;
    }>();
    expect(audit?.n).toBe(1);
  });

  it('reads vCards and Excel workbooks', async () => {
    const token = await signIn('admin@ochs2010.test');

    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Card Member',
      'EMAIL;TYPE=INTERNET:card@example.com',
      'TEL;TYPE=CELL:0803 777 0001',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:4.0',
      'N:Folded;Second;;;',
      'item1.EMAIL:second@exa',
      ' mple.com',
      'END:VCARD',
    ].join('\r\n');
    const vcfJob = await mapAndStage(token, (await upload(token, 'contacts.vcf', vcf)).body.job.id);
    expect(vcfJob.counts.new).toBe(2);

    const encode = (text: string) => new TextEncoder().encode(text);
    const workbook = zipSync({
      '[Content_Types].xml': encode('<Types/>'),
      'xl/workbook.xml': encode(
        '<workbook><sheets><sheet name="Members" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': encode(
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="x"/></Relationships>',
      ),
      'xl/sharedStrings.xml': encode(
        '<sst><si><t>Name</t></si><si><t>Phone</t></si><si><t>Excel &amp; Co</t></si></sst>',
      ),
      'xl/worksheets/sheet1.xml': encode(
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>8037770002</v></c></row></sheetData></worksheet>',
      ),
    });
    const xlsx = await upload(token, 'members.xlsx', workbook);
    expect(xlsx.status).toBe(201);
    const xlsxJob = await mapAndStage(token, xlsx.body.job.id);
    expect(xlsxJob.counts.new).toBe(1);

    const rows = await call<{ items: Array<{ full_name: string; phone: string }> }>(
      `/imports/${xlsxJob.id}/rows?filter=all`,
      token,
    );
    expect(rows.body.items[0]).toMatchObject({ full_name: 'Excel & Co', phone: '+2348037770002' });
  });

  it('refuses unknown formats and hides imports from other workspaces', async () => {
    const token = await signIn('registrar@ochs2010.test');
    expect((await upload(token, 'members.pdf', 'nope')).status).toBe(422);

    const job = (await upload(token, 'members.csv', CSV)).body.job;
    const umpire = await signIn('umpire1@ochs2010.test');
    expect((await call(`/imports/${job.id}`, umpire)).status).toBe(404);

    expect((await call(`/imports/${job.id}`, token, { method: 'DELETE' })).status).toBe(204);
    expect((await call<{ job: Job }>(`/imports/${job.id}`, token)).body.job.status).toBe('cancelled');
  });

  it('re-checks dependent rows, guards shared member numbers and waits for earlier batches', async () => {
    const token = await signIn('registrar@ochs2010.test');
    const csv = [
      'Full Name,E-mail,Phone No,Member ID',
      'Root Person,root@example.com,,',
      'Second Person,root@example.com,0803 555 0101,',
      'Third Person,,0803 555 0101,OCHS-10-951',
      'Fourth Person,fourth@example.com,,OCHS-10-951',
    ].join('\n');
    const job = await mapAndStage(token, (await upload(token, 'chain.csv', csv)).body.job.id);
    const rows = async () =>
      new Map(
        (await call<{ items: Row[] }>(`/imports/${job.id}/rows?filter=all`, token)).body.items.map((row) => [
          row.row_number,
          row,
        ]),
      );

    const staged = await rows();
    expect(staged.get(3)).toMatchObject({ status: 'duplicate', match_row_number: 2 });
    expect(staged.get(4)).toMatchObject({ status: 'duplicate', match_row_number: 2 });
    expect(staged.get(5)).toMatchObject({ status: 'duplicate', match_row_number: 2 });

    const keepBoth = await call(`/imports/${job.id}/rows/5`, token, {
      method: 'PATCH',
      body: { resolution: 'keep_both' },
    });
    expect(keepBoth.status).toBe(422);

    await call(`/imports/${job.id}/rows/2`, token, { method: 'PATCH', body: { fields: { email: 'not-an-email' } } });
    const services = buildServices(env);
    await services.processImportBatch.execute({ jobId: job.id, phase: 'stage', offset: 500 });
    expect((await call<{ job: Job }>(`/imports/${job.id}`, token)).body.job.status).toBe('staging');
    await drain(job.id);

    const rechecked = await rows();
    expect(rechecked.get(2)?.status).toBe('invalid');
    expect(rechecked.get(3)).toMatchObject({ status: 'new', match_row_number: null });
    expect(rechecked.get(4)).toMatchObject({ status: 'duplicate', match_row_number: 3 });
    expect(rechecked.get(5)).toMatchObject({ status: 'duplicate', match_row_number: 3 });

    expect((await call(`/imports/${job.id}/commit`, token, { method: 'POST' })).status).toBe(202);
    await drain(job.id);
    expect((await call<{ job: Job }>(`/imports/${job.id}`, token)).body.job.status).toBe('committed');
    const committed = await call<{ items: Array<{ full_name: string; phone: string | null }> }>(
      '/workspaces/ochs2010-alumni/members?q=root@example.com',
      token,
    );
    expect(committed.body.items).toMatchObject([{ full_name: 'Second Person', phone: '+2348035550101' }]);
  });
});
