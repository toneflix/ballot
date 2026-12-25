import type {
  AccessCatalog,
  AddCandidate,
  Authenticate,
  CheckReceipt,
  CleanStorage,
  CloseElection,
  CreateElection,
  CreateMockElection,
  CreateWorkspace,
  EndSession,
  GetBallot,
  GetBranding,
  GetElection,
  GetElectionOverview,
  GetImport,
  GetLiveResults,
  GetLogo,
  GetOfficialTallies,
  GetWorkspace,
  GrantRole,
  ImportProblemReport,
  ListCommitments,
  ListImports,
  ListMyRoles,
  ListPublishedBallots,
  ListPublishedReceipts,
  ListResultSignatures,
  ListRoleAssignments,
  ListSystemPermissions,
  ListWorkspaceAudit,
  ListWorkspaceElections,
  ListWorkspaces,
  ManageCandidates,
  ManageCustomRoles,
  ManageOffices,
  MapImport,
  MemberNormalizer,
  MemberRegistry,
  MoveElectionStage,
  ProcessImportBatch,
  PurgeExpiredSignIns,
  RequestSignInLink,
  ResetData,
  ResolveElectionId,
  ResultPermissions,
  ReviewImport,
  RevokeRole,
  ScheduledOpening,
  ScheduledResults,
  SetColorScheme,
  SetLogo,
  SetResultsVisibility,
  SignResult,
  StartImport,
  StartSession,
  UpdateElection,
  UpdateWorkspace,
  VerifyAuditChain,
  VoterList,
  WatchResults,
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
  customRoles: ManageCustomRoles;
  accessCatalog: () => AccessCatalog;
  createElection: CreateElection;
  createMockElection: CreateMockElection;
  getElection: GetElection;
  resolveElectionId: ResolveElectionId;
  updateElection: UpdateElection;
  moveElectionStage: MoveElectionStage;
  scheduledOpening: ScheduledOpening;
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
  getElectionOverview: GetElectionOverview;
  getLiveResults: GetLiveResults;
  getOfficialTallies: GetOfficialTallies;
  watchResults: WatchResults;
  listCommitments: ListCommitments;
  listPublishedBallots: ListPublishedBallots;
  listPublishedReceipts: ListPublishedReceipts;
  checkReceipt: CheckReceipt;
  closeElection: CloseElection;
  listResultSignatures: ListResultSignatures;
  resultPermissions: ResultPermissions;
  signResult: SignResult;
  setResultsVisibility: SetResultsVisibility;
  scheduledResults: ScheduledResults;
  getBranding: GetBranding;
  setColorScheme: SetColorScheme;
  setLogo: SetLogo;
  getLogo: GetLogo;
  resetData: ResetData;
  cleanStorage: CleanStorage;
  voting: VotingServices;
}

export type ServicesFactory = (env: Bindings) => Services;
