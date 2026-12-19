import {
  IMPORT_FORMATS,
  IMPORT_RESOLUTIONS,
  IMPORT_ROW_STATUSES,
  IMPORT_STATUSES,
  IMPORT_TARGETS,
  type ImportJob,
  type ImportRow,
  type Member,
  type RegistrySummary,
  type VoterListMember,
} from '@ballot/app';
import { z } from '@hono/zod-openapi';

export const MemberSchema = z
  .object({
    id: z.string(),
    workspace_id: z.string(),
    full_name: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    external_ref: z.string().nullable(),
    attributes: z.record(z.string(), z.string()),
    sample: z.boolean(),
    created_at: z.string(),
    updated_at: z.string().nullable(),
  })
  .openapi('Member');

export const MemberInputSchema = z
  .object({
    full_name: z.string().max(500).nullable().optional(),
    email: z.string().max(500).nullable().optional(),
    phone: z.string().max(100).nullable().optional(),
    external_ref: z.string().max(200).nullable().optional(),
    attributes: z.record(z.string().max(100), z.string().max(1000)).optional(),
  })
  .openapi('MemberInput');

export const MemberIssueSchema = z
  .object({ code: z.string(), field: z.string(), severity: z.enum(['error', 'warning', 'notice']) })
  .openapi('MemberIssue');

export const RegistrySummarySchema = z
  .object({
    total: z.number().int(),
    reachable_by_email: z.number().int(),
    phone_only: z.number().int(),
    no_contact: z.number().int(),
  })
  .openapi('RegistrySummary');

export const VoterSchema = z
  .object({
    id: z.string(),
    election_id: z.string(),
    member_id: z.string(),
    status: z.enum(['listed', 'removed']),
    created_at: z.string(),
    member: z.object({
      full_name: z.string(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      external_ref: z.string().nullable(),
    }),
  })
  .openapi('Voter');

export const ColumnMappingSchema = z
  .object({
    index: z.number().int().min(0),
    target: z.enum(IMPORT_TARGETS),
    attribute: z.string().max(100).optional(),
  })
  .openapi('ColumnMapping');

export const ImportMappingSchema = z.object({ columns: z.array(ColumnMappingSchema).max(60) }).openapi('ImportMapping');

export const ImportJobSchema = z
  .object({
    id: z.string(),
    workspace_id: z.string(),
    election_id: z.string().nullable(),
    file_name: z.string(),
    format: z.enum(IMPORT_FORMATS),
    sheet: z.string().nullable(),
    mapping: z.union([ImportMappingSchema, z.null()]),
    status: z.enum(IMPORT_STATUSES),
    total_rows: z.number().int(),
    staged_rows: z.number().int(),
    committed_rows: z.number().int(),
    counts: z.object({
      new: z.number().int(),
      update: z.number().int(),
      duplicate: z.number().int(),
      invalid: z.number().int(),
      flagged: z.number().int(),
    }),
    error: z.string().nullable(),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .openapi('ImportJob');

export const ImportPreviewSchema = z
  .object({
    headers: z.array(z.string()),
    rows: z.array(z.object({ number: z.number().int(), cells: z.array(z.string()) })),
    sheets: z.array(z.string()),
    sheet: z.string().nullable(),
    suggested: ImportMappingSchema,
  })
  .openapi('ImportPreview');

export const ImportRowSchema = z
  .object({
    row_number: z.number().int(),
    input: MemberInputSchema,
    full_name: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    external_ref: z.string().nullable(),
    attributes: z.record(z.string(), z.string()),
    issues: z.array(MemberIssueSchema),
    status: z.enum(IMPORT_ROW_STATUSES),
    match_member_id: z.string().nullable(),
    match_row_number: z.number().int().nullable(),
    resolution: z.enum(IMPORT_RESOLUTIONS).nullable(),
  })
  .openapi('ImportRow');

export const RegistryPresent = {
  member: (member: Member) => ({
    id: member.id,
    workspace_id: member.workspaceId,
    full_name: member.fullName,
    email: member.email,
    phone: member.phone,
    external_ref: member.externalRef,
    attributes: member.attributes,
    sample: member.sample,
    created_at: member.createdAt,
    updated_at: member.updatedAt,
  }),

  summary: (summary: RegistrySummary) => ({
    total: summary.total,
    reachable_by_email: summary.reachableByEmail,
    phone_only: summary.phoneOnly,
    no_contact: summary.noContact,
  }),

  voter: (voter: VoterListMember) => ({
    id: voter.id,
    election_id: voter.electionId,
    member_id: voter.memberId,
    status: voter.status,
    created_at: voter.createdAt,
    member: {
      full_name: voter.member.fullName,
      email: voter.member.email,
      phone: voter.member.phone,
      external_ref: voter.member.externalRef,
    },
  }),

  job: (job: ImportJob) => ({
    id: job.id,
    workspace_id: job.workspaceId,
    election_id: job.electionId,
    file_name: job.fileName,
    format: job.format,
    sheet: job.sheet,
    mapping: job.mapping,
    status: job.status,
    total_rows: job.totalRows,
    staged_rows: job.stagedRows,
    committed_rows: job.committedRows,
    counts: job.counts,
    error: job.error,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  }),

  row: (row: ImportRow) => ({
    row_number: row.rowNumber,
    input: row.input,
    full_name: row.fullName,
    email: row.email,
    phone: row.phone,
    external_ref: row.externalRef,
    attributes: row.attributes,
    issues: row.issues,
    status: row.status,
    match_member_id: row.matchMemberId,
    match_row_number: row.matchRowNumber,
    resolution: row.resolution,
  }),
};
