import type {
  AddCandidate,
  Authenticate,
  CreateElection,
  CreateWorkspace,
  EndSession,
  GetBallot,
  GetElection,
  GetImport,
  GetWorkspace,
  GrantRole,
  ImportProblemReport,
  ListImports,
  ListMyRoles,
  ListRoleAssignments,
  ListSystemPermissions,
  ListWorkspaceAudit,
  ListWorkspaceElections,
  ListWorkspaces,
  ManageCandidates,
  ManageOffices,
  MapImport,
  MemberNormalizer,
  MemberRegistry,
  ProcessImportBatch,
  PurgeExpiredSignIns,
  RequestSignInLink,
  ReviewImport,
  RevokeRole,
  StartImport,
  StartSession,
  UpdateElection,
  UpdateWorkspace,
  VerifyAuditChain,
  VoterList,
} from '@ballot/app';
import type { Bindings } from './env';
import type { VotingServices } from './voting-services';

/** The use cases routes can call. Built per request by the Worker entry, so route code never touches adapters. */
export interface Services {
  authenticate: Authenticate;
  requestSignInLink: RequestSignInLink;
  startSession: StartSession;
  endSession: EndSession;
  listMyRoles: ListMyRoles;
  listWorkspaces: ListWorkspaces;
  getWorkspace: GetWorkspace;
  listWorkspaceElections: ListWorkspaceElections;
  purgeExpiredSignIns: PurgeExpiredSignIns;
  listSystemPermissions: ListSystemPermissions;
  createWorkspace: CreateWorkspace;
  updateWorkspace: UpdateWorkspace;
  memberNormalizer: MemberNormalizer;
  listRoleAssignments: ListRoleAssignments;
  grantRole: GrantRole;
  revokeRole: RevokeRole;
  createElection: CreateElection;
  getElection: GetElection;
  updateElection: UpdateElection;
  getBallot: GetBallot;
  manageOffices: ManageOffices;
  addCandidate: AddCandidate;
  manageCandidates: ManageCandidates;
  memberRegistry: MemberRegistry;
  voterList: VoterList;
  startImport: StartImport;
  getImport: GetImport;
  mapImport: MapImport;
  reviewImport: ReviewImport;
  listImports: ListImports;
  importProblemReport: ImportProblemReport;
  processImportBatch: ProcessImportBatch;
  listWorkspaceAudit: ListWorkspaceAudit;
  verifyAuditChain: VerifyAuditChain;
  voting: VotingServices;
}

export type ServicesFactory = (env: Bindings) => Services;
