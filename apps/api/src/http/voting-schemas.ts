import {
  ACCREDITATION_METHODS,
  BallotLimits,
  CODE_CHANNELS,
  ELECTION_STATUSES,
  ID_REVIEW_STATUSES,
  IDENTITY_CHECKS,
  PASS_PURPOSES,
  WHO_CAN_NOMINATE,
} from '@ballot/app';
import { z } from '@hono/zod-openapi';

export const ElectionParams = z.object({
  election: z.string().min(1).max(64).openapi({ description: 'Election id.' }),
});

export const ChannelSchema = z.enum(CODE_CHANNELS).openapi('CodeChannel');
export const AccreditationMethodSchema = z.enum(ACCREDITATION_METHODS).openapi('AccreditationMethod');
export const WhoCanNominateSchema = z.enum(WHO_CAN_NOMINATE).openapi('WhoCanNominate');

const isoTime = z.iso.datetime({ offset: true });

/** A file field in a multipart form. */
export const FileField = z
  .custom<File>((value) => value instanceof File, { message: 'Attach a file.' })
  .openapi({ type: 'string', format: 'binary' });

export const PublicElectionSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    title: z.string(),
    status: z.enum(ELECTION_STATUSES),
    opens_at: z.string().nullable(),
    closes_at: z.string().nullable(),
    mock: z.boolean(),
    workspace: z.object({ name: z.string(), slug: z.string() }),
    accreditation_open: z.boolean(),
    voting_open: z.boolean(),
    identity_check: z.enum(IDENTITY_CHECKS),
    id_review: z
      .boolean()
      .openapi({ description: 'Whether voters without a usable contact can ask an umpire to check their ID.' }),
    nominations: z
      .object({
        open: z.boolean(),
        who: WhoCanNominateSchema,
        seconders_required: z.number().int(),
        opens_at: z.string().nullable(),
        closes_at: z.string().nullable(),
      })
      .nullable(),
  })
  .openapi('PublicElection');

export const CodeRequestSchema = z
  .object({
    contact: z.string().min(3).max(320).openapi({ example: 'member1@example.com' }),
    member_ref: z.string().max(100).optional(),
    purpose: z.enum(PASS_PURPOSES).default('vote'),
    turnstile_token: z.string().max(4096).optional(),
  })
  .openapi('CodeRequest');

export const SentCodeSchema = z
  .object({
    challenge_id: z.string().nullable(),
    channel: ChannelSchema.nullable(),
    sent_to: z.string().nullable().openapi({ example: 'm•••••@example.com' }),
    expires_at: z.string().nullable(),
    alternatives: z.array(z.object({ channel: ChannelSchema, sent_to: z.string() })),
    needs_id_review: z.boolean(),
  })
  .openapi('SentCode');

export const VerifiedSchema = z
  .object({
    election_id: z.string(),
    purpose: z.enum(PASS_PURPOSES),
    voter_name: z.string(),
    expires_at: z.string(),
  })
  .openapi('VoterVerified');

export const IdReviewFormSchema = z
  .object({
    full_name: z.string().trim().min(2).max(200),
    member_ref: z.string().max(100).optional(),
    contact: z.string().max(320).optional(),
    turnstile_token: z.string().max(4096).optional(),
    photo: FileField,
  })
  .openapi('IdReviewForm');

export const IdReviewStatusSchema = z.enum(ID_REVIEW_STATUSES).openapi('IdReviewStatus');

export const IdReviewSchema = z
  .object({
    id: z.string(),
    full_name: z.string(),
    member_ref: z.string().nullable(),
    contact: z.string().nullable(),
    status: IdReviewStatusSchema,
    note: z.string().nullable(),
    created_at: z.string(),
    reviewed_at: z.string().nullable(),
    match: z
      .object({
        entry_id: z.string(),
        full_name: z.string().nullable(),
        member_ref: z.string().nullable(),
        has_email: z.boolean(),
        has_phone: z.boolean(),
      })
      .nullable(),
  })
  .openapi('IdReview');

export const DecisionSchema = z
  .object({ approve: z.boolean(), note: z.string().trim().max(500).optional() })
  .openapi('Decision');

export const BallotOfficeSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    seats: z.number().int(),
    allow_abstain: z.boolean(),
    candidates: z.array(z.object({ id: z.string(), name: z.string() })),
  })
  .openapi('BallotOffice');

export const VoterBallotSchema = z
  .object({ election: PublicElectionSchema, offices: z.array(BallotOfficeSchema), voted: z.boolean() })
  .openapi('VoterBallot');

export const CastRequestSchema = z
  .object({
    choices: z.array(z.object({ office_id: z.string().max(64), candidate_id: z.string().max(64).nullable() })).max(50),
  })
  .openapi('CastRequest');

export const PolicySchema = z
  .object({
    methods: z.array(AccreditationMethodSchema).min(1).max(3),
    fallback: z.boolean(),
    identity_check: z.enum(IDENTITY_CHECKS),
    starts_at: isoTime.nullable(),
    ends_at: isoTime.nullable(),
  })
  .openapi('AccreditationPolicyInput');

export const PolicyViewSchema = PolicySchema.extend({ updated_at: z.string().nullable() }).openapi(
  'AccreditationPolicy',
);

export const OverviewSchema = z
  .object({
    listed: z.number().int(),
    accredited: z.number().int(),
    voted: z.number().int(),
    pending_reviews: z.number().int(),
  })
  .openapi('AccreditationOverview');

export const RosterEntrySchema = z
  .object({
    id: z.string(),
    full_name: z.string(),
    member_ref: z.string().nullable(),
    accreditation_method: AccreditationMethodSchema.nullable(),
    voted_on: z.string().nullable().openapi({ description: 'The day the voter voted. The time is never kept.' }),
  })
  .openapi('RosterEntry');

export const StageSchema = z
  .object({
    stage: z.enum(['awaiting_seconders', 'awaiting_nominee', 'ready_for_review', 'approved', 'rejected', 'withdrawn']),
    missing: z.number().int().optional(),
  })
  .openapi('NominationStage');

export const PublicNominationSchema = z
  .object({
    id: z.string(),
    election_id: z.string(),
    office: z.object({ id: z.string(), title: z.string() }),
    nominee_name: z.string(),
    nominator_name: z.string(),
    reason: z.string(),
    statement: z.string().nullable(),
    seconds: z.number().int(),
    seconders_required: z.number().int(),
    accepted: z.boolean(),
    stage: StageSchema,
  })
  .openapi('PublicNomination');

export const NominationSchema = PublicNominationSchema.extend({
  nominator_entry_id: z.string().nullable(),
  decision_note: z.string().nullable(),
  decided_at: z.string().nullable(),
  candidate_id: z.string().nullable(),
  has_photo: z.boolean(),
  created_at: z.string(),
}).openapi('Nomination');

export const NominationSettingsSchema = z
  .object({
    who: WhoCanNominateSchema,
    seconders_required: z.number().int().min(0).max(10),
    per_person_per_office: z.number().int().min(1).max(10),
    allow_self: z.boolean(),
    show_public: z.boolean(),
    opens_at: isoTime.nullable(),
    closes_at: isoTime.nullable(),
  })
  .openapi('NominationSettingsInput');

export const NominationSettingsViewSchema = NominationSettingsSchema.extend({
  closed_at: z.string().nullable(),
  updated_at: z.string().nullable(),
}).openapi('NominationSettings');

export const NominationCountsSchema = z
  .object({
    total: z.number().int(),
    waiting: z.number().int(),
    ready: z.number().int(),
    approved: z.number().int(),
    offices: z.array(z.object({ id: z.string(), title: z.string() })),
  })
  .openapi('NominationCounts');

export const NominationRequestSchema = z
  .object({
    office_id: z.string().max(64),
    nominee_member_id: z.string().max(64),
    reason: z.string().trim().min(3).max(2000),
    nominator_name: z.string().trim().max(200).optional(),
    turnstile_token: z.string().max(4096).optional(),
  })
  .openapi('NominationRequest');

export const InvitationTokenSchema = z.object({ token: z.string().min(1).max(200) }).openapi('InvitationToken');

export const InvitationAnswerSchema = z
  .object({
    token: z.string().min(1).max(200),
    accept: z.boolean(),
    statement: z.string().trim().max(BallotLimits.MAX_STATEMENT_LENGTH).optional(),
  })
  .openapi('InvitationAnswer');
