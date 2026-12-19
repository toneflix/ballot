import { IMPORT_RESOLUTIONS, IMPORT_ROW_STATUSES, type MemberInput, Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import {
  ImportJobSchema,
  ImportMappingSchema,
  ImportPreviewSchema,
  ImportRowSchema,
  MemberInputSchema,
  RegistryPresent,
} from './registry-shapes';

const session = { security: [{ session: [] }], middleware: [requireSession] };
const ImportParams = z.object({ import: z.string().min(1).openapi({ description: 'Import job id.' }) });
const ImportJobBody = z.object({ job: ImportJobSchema }).openapi('ImportJobBody');
const changeErrors = {
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  409: errorResponses[409],
  422: errorResponses[422],
};

const startImport = createRoute({
  method: 'post',
  path: '/workspaces/{workspace}/imports',
  tags: ['Imports'],
  summary: 'Upload a member list (CSV, Excel .xlsx or VCF, up to 5 MB)',
  description: 'The raw file is the body. With `election`, committed members are also added to its voter list.',
  ...session,
  request: {
    params: z.object({ workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.' }) }),
    query: z.object({
      file_name: z.string().min(1).max(200).openapi({ example: 'members.xlsx' }),
      election: z.string().optional(),
    }),
    body: {
      required: true,
      content: { 'application/octet-stream': { schema: z.string().openapi({ format: 'binary' }) } },
    },
  },
  responses: { 201: json(ImportJobBody, 'The import, waiting for its mapping.'), ...changeErrors },
});

const listImports = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/imports',
  tags: ['Imports'],
  summary: 'Imports in a workspace, newest first',
  ...session,
  request: { params: z.object({ workspace: z.string().min(1) }), query: PageQuerySchema },
  responses: { 200: json(pageOf(ImportJobSchema, 'ImportJobPage'), 'A page of imports.'), ...changeErrors },
});

const getImport = createRoute({
  method: 'get',
  path: '/imports/{import}',
  tags: ['Imports'],
  summary: 'An import, with a preview and suggested mapping while it waits for one',
  ...session,
  request: {
    params: ImportParams,
    query: z.object({ sheet: z.string().optional().openapi({ description: 'Workbook sheet to preview.' }) }),
  },
  responses: {
    200: json(
      z.object({ job: ImportJobSchema, preview: z.union([ImportPreviewSchema, z.null()]) }).openapi('ImportView'),
      'The import.',
    ),
    ...changeErrors,
  },
});

const mapImport = createRoute({
  method: 'post',
  path: '/imports/{import}/mapping',
  tags: ['Imports'],
  summary: 'Save the column mapping and start checking rows',
  ...session,
  request: {
    params: ImportParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({ mapping: ImportMappingSchema, sheet: z.string().optional() })
            .openapi('ImportMappingRequest'),
        },
      },
    },
  },
  responses: { 202: json(ImportJobBody, 'Checking has started.'), ...changeErrors },
});

const listRows = createRoute({
  method: 'get',
  path: '/imports/{import}/rows',
  tags: ['Imports'],
  summary: 'The validation report: staged rows, by default those that need a look',
  ...session,
  request: {
    params: ImportParams,
    query: PageQuerySchema.extend({
      filter: z.enum(['needs_review', 'all', ...IMPORT_ROW_STATUSES]).default('needs_review'),
    }),
  },
  responses: { 200: json(pageOf(ImportRowSchema, 'ImportRowPage'), 'A page of rows.'), ...changeErrors },
});

const reviseRow = createRoute({
  method: 'patch',
  path: '/imports/{import}/rows/{row}',
  tags: ['Imports'],
  summary: 'Fix a row, or choose what happens to a duplicate',
  ...session,
  request: {
    params: ImportParams.extend({ row: z.coerce.number().int().min(0) }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z
            .object({
              fields: MemberInputSchema.optional(),
              resolution: z.enum(IMPORT_RESOLUTIONS).nullable().optional(),
            })
            .openapi('ImportRowRevision'),
        },
      },
    },
  },
  responses: {
    200: json(z.object({ row: ImportRowSchema, job: ImportJobSchema }).openapi('ImportRowRevised'), 'The row.'),
    ...changeErrors,
  },
});

const commitImport = createRoute({
  method: 'post',
  path: '/imports/{import}/commit',
  tags: ['Imports'],
  summary: 'Commit the checked rows to the registry (and voter list), skipping invalid ones',
  ...session,
  request: { params: ImportParams },
  responses: { 202: json(ImportJobBody, 'Committing has started.'), ...changeErrors },
});

const cancelImport = createRoute({
  method: 'delete',
  path: '/imports/{import}',
  tags: ['Imports'],
  summary: 'Cancel an import that is not running and delete its file',
  ...session,
  request: { params: ImportParams },
  responses: { 204: { description: 'Cancelled.' }, ...changeErrors },
});

const problems = createRoute({
  method: 'get',
  path: '/imports/{import}/problems.csv',
  tags: ['Imports'],
  summary: 'Rows that need a look, as CSV',
  ...session,
  request: { params: ImportParams },
  responses: {
    200: { description: 'CSV.', content: { 'text/csv': { schema: z.string() } } },
    ...changeErrors,
  },
});

export function registerRegistryImportRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(startImport, async (c) => {
    const { file_name, election } = c.req.valid('query');
    const job = await c.var.services.startImport.execute(c.var.auth.user, c.req.valid('param').workspace, {
      fileName: file_name,
      bytes: new Uint8Array(await c.req.arrayBuffer()),
      electionId: election,
    });

    return c.json({ job: RegistryPresent.job(job) }, 201);
  });

  app.openapi(listImports, async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const page = await c.var.services.listImports.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items.map(RegistryPresent.job), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(getImport, async (c) => {
    const view = await c.var.services.getImport.execute(
      c.var.auth.user,
      c.req.valid('param').import,
      c.req.valid('query').sheet,
    );

    return c.json({ job: RegistryPresent.job(view.job), preview: view.preview }, 200);
  });

  app.openapi(mapImport, async (c) => {
    const job = await c.var.services.mapImport.execute(
      c.var.auth.user,
      c.req.valid('param').import,
      c.req.valid('json'),
    );

    return c.json({ job: RegistryPresent.job(job) }, 202);
  });

  app.openapi(listRows, async (c) => {
    const { limit, cursor, filter } = c.req.valid('query');
    const page = await c.var.services.reviewImport.listRows(
      c.var.auth.user,
      c.req.valid('param').import,
      filter,
      Pagination.request(limit, cursor),
    );

    return c.json({ items: page.items.map(RegistryPresent.row), next_cursor: page.nextCursor }, 200);
  });

  app.openapi(reviseRow, async (c) => {
    const { import: jobId, row } = c.req.valid('param');
    const body = c.req.valid('json');
    const revised = await c.var.services.reviewImport.revise(c.var.auth.user, jobId, row, {
      fields: body.fields as MemberInput | undefined,
      resolution: body.resolution,
    });

    return c.json({ row: RegistryPresent.row(revised.row), job: RegistryPresent.job(revised.job) }, 200);
  });

  app.openapi(commitImport, async (c) => {
    const job = await c.var.services.reviewImport.commit(c.var.auth.user, c.req.valid('param').import);

    return c.json({ job: RegistryPresent.job(job) }, 202);
  });

  app.openapi(cancelImport, async (c) => {
    await c.var.services.reviewImport.cancel(c.var.auth.user, c.req.valid('param').import);

    return c.body(null, 204);
  });

  app.openapi(problems, async (c) => {
    const report = await c.var.services.importProblemReport.open(c.var.auth.user, c.req.valid('param').import);
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const next = await report.lines.next();
        if (next.done) {
          controller.close();
        } else {
          controller.enqueue(encoder.encode(next.value));
        }
      },
    });

    return c.body(stream, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${report.fileName.replace(/"/g, '')}"`,
    });
  });
}
