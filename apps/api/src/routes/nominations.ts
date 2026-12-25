import { Pagination } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { PublicElectionParams } from '../http/public-election';
import { requireSession } from '../http/require-session';
import { errorResponses, json, PageQuerySchema, pageOf } from '../http/schemas';
import { VoterPassCookie } from '../http/voter-pass-cookie';
import { PresentVoting } from '../http/voting-presenters';
import {
  DecisionSchema,
  ElectionParams,
  FileField,
  InvitationAnswerSchema,
  InvitationTokenSchema,
  NominationCountsSchema,
  NominationRequestSchema,
  NominationSchema,
  NominationSettingsSchema,
  NominationSettingsViewSchema,
  PublicNominationSchema,
} from '../http/voting-schemas';

const NominationParams = z.object({ nomination: z.string().min(1).max(64) });
const ElectionNominationParams = ElectionParams.merge(NominationParams);
const body = <T extends z.ZodTypeAny>(schema: T) => ({ required: true, content: { 'application/json': { schema } } });
const passNote = `Needs a nomination voter pass (cookie or ${VoterPassCookie.HEADER}), except where anyone may nominate.`;

const form = createRoute({
  method: 'get',
  path: '/public/elections/{election}/nomination-form',
  tags: ['Nominations'],
  summary: 'The offices open for nomination and who is nominating',
  description: passNote,
  request: { params: PublicElectionParams },
  responses: {
    200: json(
      z
        .object({
          offices: z.array(z.object({ id: z.string(), title: z.string() })),
          nominator: z.object({ name: z.string() }).nullable(),
        })
        .openapi('NominationForm'),
      'The form.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const nominees = createRoute({
  method: 'get',
  path: '/public/elections/{election}/nominees',
  tags: ['Nominations'],
  summary: 'Search the voter list for a nominee',
  description: passNote,
  request: {
    params: PublicElectionParams,
    query: z.object({ q: z.string().max(100), turnstile_token: z.string().max(4096).optional() }),
  },
  responses: {
    200: json(
      z
        .object({ items: z.array(z.object({ member_id: z.string(), full_name: z.string() })) })
        .openapi('NomineeMatches'),
      'Up to 10 listed voters.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const submit = createRoute({
  method: 'post',
  path: '/public/elections/{election}/nominations',
  tags: ['Nominations'],
  summary: 'Nominate a listed voter for an office',
  description: passNote,
  request: { params: PublicElectionParams, body: body(NominationRequestSchema) },
  responses: {
    201: json(PublicNominationSchema, 'Nominated. Seconders and the nominee come next.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const view = createRoute({
  method: 'get',
  path: '/public/nominations/{nomination}',
  tags: ['Nominations'],
  summary: 'A nomination, as seconders see it',
  request: { params: NominationParams },
  responses: { 200: json(PublicNominationSchema, 'The nomination.'), 404: errorResponses[404] },
});

const second = createRoute({
  method: 'post',
  path: '/public/nominations/{nomination}/seconds',
  tags: ['Nominations'],
  summary: 'Second a nomination',
  description: `Needs a nomination voter pass (cookie or ${VoterPassCookie.HEADER}).`,
  request: { params: NominationParams },
  responses: {
    201: json(PublicNominationSchema, 'Seconded.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const invitation = createRoute({
  method: 'post',
  path: '/public/nomination-invitations/view',
  tags: ['Nominations'],
  summary: 'The nomination a nominee was invited to answer',
  request: { body: body(InvitationTokenSchema) },
  responses: { 200: json(PublicNominationSchema, 'The nomination.'), 404: errorResponses[404] },
});

const respond = createRoute({
  method: 'post',
  path: '/public/nomination-invitations/answer',
  tags: ['Nominations'],
  summary: 'Accept or decline a nomination',
  request: { body: body(InvitationAnswerSchema) },
  responses: {
    200: json(PublicNominationSchema, 'Answered.'),
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const photo = createRoute({
  method: 'post',
  path: '/public/nomination-invitations/photo',
  tags: ['Nominations'],
  summary: "Upload the nominee's photo",
  request: {
    body: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: z.object({ token: z.string().min(1).max(200), photo: FileField }).openapi('NomineePhoto'),
        },
      },
    },
  },
  responses: {
    204: { description: 'Saved.' },
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const getSettings = createRoute({
  method: 'get',
  path: '/elections/{election}/nomination-settings',
  tags: ['Nominations'],
  summary: "The election's nomination rules and window",
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionParams },
  responses: {
    200: json(
      z.object({ settings: NominationSettingsViewSchema.nullable() }).openapi('NominationSettingsView'),
      'The rules.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const saveSettings = createRoute({
  method: 'put',
  path: '/elections/{election}/nomination-settings',
  tags: ['Nominations'],
  summary: "Set the election's nomination rules and window",
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionParams, body: body(NominationSettingsSchema) },
  responses: {
    200: json(NominationSettingsViewSchema, 'The saved rules.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const list = createRoute({
  method: 'get',
  path: '/elections/{election}/nominations',
  tags: ['Nominations'],
  summary: "The election's nominations, with who nominated and seconded",
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionParams, query: PageQuerySchema.extend({ office: z.string().max(64).optional() }) },
  responses: {
    200: json(pageOf(NominationSchema, 'NominationPage'), 'A page of nominations.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const counts = createRoute({
  method: 'get',
  path: '/elections/{election}/nominations/summary',
  tags: ['Nominations'],
  summary: 'Nomination counts by stage, and the offices open for nomination',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionParams },
  responses: {
    200: json(NominationCountsSchema, 'The counts.'),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
  },
});

const decide = createRoute({
  method: 'post',
  path: '/elections/{election}/nominations/{nomination}/decision',
  tags: ['Nominations'],
  summary: 'Approve or reject a nomination',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionNominationParams, body: body(DecisionSchema) },
  responses: {
    204: { description: 'Decided.' },
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

const close = createRoute({
  method: 'post',
  path: '/elections/{election}/nominations/close',
  tags: ['Nominations'],
  summary: 'Close nominations and add approved nominees to the ballot',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: ElectionParams },
  responses: {
    200: json(
      z
        .object({
          candidates_added: z.number().int(),
          skipped: z.array(z.object({ nomination_id: z.string(), reason: z.string() })),
        })
        .openapi('NominationsClosed'),
      'Closed. Approved nominees who can no longer stand are listed under skipped.',
    ),
    401: errorResponses[401],
    403: errorResponses[403],
    404: errorResponses[404],
    422: errorResponses[422],
  },
});

export function registerNominationRoutes(app: OpenAPIHono<AppEnv>) {
  const present = async (c: { var: AppEnv['Variables'] }, nominationId: string) => {
    const { nomination, stage, settings } = await c.var.services.voting.voterNominations.view(nominationId);

    return PresentVoting.publicNomination(nomination, stage, settings.secondersRequired);
  };

  app.openapi(form, async (c) => {
    const result = await c.var.services.voting.voterNominations.form(VoterPassCookie.read(c), c.var.electionId);

    return c.json(
      {
        offices: result.offices.map((office) => ({ id: office.id, title: office.title })),
        nominator: result.nominator,
      },
      200,
    );
  });

  app.openapi(nominees, async (c) => {
    const query = c.req.valid('query');
    const matches = await c.var.services.voting.voterNominations.searchNominees(
      VoterPassCookie.read(c),
      c.var.electionId,
      query.q,
      { token: query.turnstile_token, ip: c.req.header('CF-Connecting-IP') ?? null },
    );

    return c.json({ items: matches.map((voter) => ({ member_id: voter.memberId, full_name: voter.fullName })) }, 200);
  });

  app.openapi(submit, async (c) => {
    const input = c.req.valid('json');
    const nomination = await c.var.services.voting.voterNominations.submit(
      VoterPassCookie.read(c),
      c.var.electionId,
      {
        officeId: input.office_id,
        nomineeMemberId: input.nominee_member_id,
        reason: input.reason,
        nominatorName: input.nominator_name,
      },
      { token: input.turnstile_token, ip: c.req.header('CF-Connecting-IP') ?? null },
    );

    return c.json(await present(c, nomination.id), 201);
  });

  app.openapi(view, async (c) => c.json(await present(c, c.req.valid('param').nomination), 200));

  app.openapi(second, async (c) => {
    const nomination = await c.var.services.voting.voterNominations.second(
      VoterPassCookie.read(c),
      c.req.valid('param').nomination,
    );

    return c.json(await present(c, nomination.id), 201);
  });

  app.openapi(invitation, async (c) => {
    const { nomination, stage, settings } = await c.var.services.voting.voterNominations.invitation(
      c.req.valid('json').token,
    );

    return c.json(PresentVoting.publicNomination(nomination, stage, settings.secondersRequired), 200);
  });

  app.openapi(respond, async (c) => {
    const answer = c.req.valid('json');
    const nomination = await c.var.services.voting.voterNominations.respond(
      answer.token,
      answer.accept,
      answer.statement ?? null,
    );

    return c.json(await present(c, nomination.id), 200);
  });

  app.openapi(photo, async (c) => {
    const input = c.req.valid('form');
    await c.var.services.voting.voterNominations.uploadPhoto(input.token, {
      body: await input.photo.arrayBuffer(),
      contentType: input.photo.type,
    });

    return c.body(null, 204);
  });

  app.openapi(getSettings, async (c) => {
    const settings = await c.var.services.voting.nominationDesk.getSettings(
      c.var.auth.user,
      c.req.valid('param').election,
    );

    return c.json({ settings: settings ? PresentVoting.nominationSettings(settings) : null }, 200);
  });

  app.openapi(saveSettings, async (c) => {
    const input = c.req.valid('json');
    const settings = await c.var.services.voting.nominationDesk.saveSettings(
      c.var.auth.user,
      c.req.valid('param').election,
      {
        who: input.who,
        secondersRequired: input.seconders_required,
        perPersonPerOffice: input.per_person_per_office,
        allowSelf: input.allow_self,
        showPublic: input.show_public,
        opensAt: input.opens_at,
        closesAt: input.closes_at,
      },
    );

    return c.json(PresentVoting.nominationSettings(settings), 200);
  });

  app.openapi(list, async (c) => {
    const query = c.req.valid('query');
    const electionId = c.req.valid('param').election;
    const desk = c.var.services.voting.nominationDesk;
    const { settings, page } = await desk.list(
      c.var.auth.user,
      electionId,
      query.office,
      Pagination.request(query.limit, query.cursor),
    );

    return c.json(
      {
        items: page.items.map((item) =>
          PresentVoting.nomination(item.nomination, item.stage, settings.secondersRequired),
        ),
        next_cursor: page.nextCursor,
      },
      200,
    );
  });

  app.openapi(counts, async (c) => {
    const summary = await c.var.services.voting.nominationDesk.counts(c.var.auth.user, c.req.valid('param').election);

    return c.json(PresentVoting.nominationSummary(summary), 200);
  });

  app.openapi(decide, async (c) => {
    const { election, nomination } = c.req.valid('param');
    const decision = c.req.valid('json');
    await c.var.services.voting.nominationDesk.decide(
      c.var.auth.user,
      election,
      nomination,
      decision.approve,
      decision.note ?? null,
    );

    return c.body(null, 204);
  });

  app.openapi(close, async (c) => {
    const result = await c.var.services.voting.nominationDesk.close(c.var.auth.user, c.req.valid('param').election);

    return c.json(
      {
        candidates_added: result.candidatesAdded,
        skipped: result.skipped.map((item) => ({ nomination_id: item.nominationId, reason: item.reason })),
      },
      200,
    );
  });
}
