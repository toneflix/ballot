import {
  type Candidate,
  ELECTION_STAGES,
  type ElectionView,
  type Office,
  type OfficeWithCandidates,
  STAGE_BLOCKERS,
} from '@ballot/app';
import { z } from '@hono/zod-openapi';
import { Present } from '../http/presenters';
import { ElectionSummarySchema, PermissionSchema } from '../http/schemas';

export const ElectionParams = z.object({ election: z.string().min(1).openapi({ description: 'Election id.' }) });
export const OfficeParams = z.object({ office: z.string().min(1) });
export const CandidateParams = z.object({ candidate: z.string().min(1) });

export const ElectionDetailsSchema = z
  .object({
    title: z.string().min(1).max(200),
    opens_at: z.string().nullable().optional(),
    closes_at: z.string().nullable().optional(),
  })
  .openapi('ElectionDetails');

export const ElectionRulesSchema = z
  .object({ ballot_editable: z.boolean(), voter_list_editable: z.boolean() })
  .openapi('ElectionRules');

export const ElectionViewSchema = z
  .object({
    election: ElectionSummarySchema,
    permissions: z.array(PermissionSchema),
    rules: ElectionRulesSchema,
    counts: z.object({
      offices: z.number().int(),
      candidates: z.number().int(),
      voters: z.number().int(),
      umpires: z.number().int(),
    }),
  })
  .openapi('ElectionView');

export const ElectionStageSchema = z.enum(ELECTION_STAGES).openapi('ElectionStage');

export const StagesAheadSchema = z
  .object({
    stages: z.array(
      z.object({
        stage: ElectionStageSchema,
        blockers: z.array(z.object({ code: z.enum(STAGE_BLOCKERS), message: z.string() })),
      }),
    ),
  })
  .openapi('StagesAhead');

export const OfficeInputSchema = z
  .object({
    title: z.string().min(1).max(200),
    seats: z.number().int().min(1).max(10).default(1),
    allow_abstain: z.boolean().default(true),
  })
  .openapi('OfficeInput');

export const CandidateSchema = z
  .object({
    id: z.string(),
    election_id: z.string(),
    office_id: z.string(),
    member_id: z.string().nullable(),
    name: z.string(),
    statement: z.string().nullable(),
    has_photo: z.boolean(),
    position: z.number().int(),
  })
  .openapi('Candidate');

export const OfficeSchema = z
  .object({
    id: z.string(),
    election_id: z.string(),
    title: z.string(),
    seats: z.number().int(),
    allow_abstain: z.boolean(),
    position: z.number().int(),
  })
  .openapi('Office');

export const OfficeWithCandidatesSchema = OfficeSchema.extend({ candidates: z.array(CandidateSchema) }).openapi(
  'OfficeWithCandidates',
);

export const CandidateInputSchema = z
  .object({
    office_id: z.string().min(1),
    member_id: z.string().nullable().optional(),
    name: z.string().max(200).nullable().optional(),
    statement: z.string().max(2000).nullable().optional(),
  })
  .openapi('CandidateInput');

export const CandidateChangesSchema = z
  .object({ name: z.string().min(1).max(200), statement: z.string().max(2000).nullable().optional() })
  .openapi('CandidateChanges');

export const ElectionPresent = {
  view: (view: ElectionView) => ({
    election: Present.election(view.election),
    permissions: view.permissions,
    rules: view.rules,
    counts: view.counts,
  }),

  office: (office: Office) => ({
    id: office.id,
    election_id: office.electionId,
    title: office.title,
    seats: office.seats,
    allow_abstain: office.allowAbstain,
    position: office.position,
  }),

  candidate: (candidate: Candidate) => ({
    id: candidate.id,
    election_id: candidate.electionId,
    office_id: candidate.officeId,
    member_id: candidate.memberId,
    name: candidate.name,
    statement: candidate.statement,
    has_photo: candidate.photoKey !== null,
    position: candidate.position,
  }),

  officeWithCandidates: (office: OfficeWithCandidates) => ({
    ...ElectionPresent.office(office),
    candidates: office.candidates.map(ElectionPresent.candidate),
  }),
};
