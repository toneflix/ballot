import type {
  Authenticate,
  CheckReceipt,
  CloseElection,
  EndSession,
  GetBranding,
  GetElectionOverview,
  GetLiveResults,
  GetLogo,
  GetOfficialTallies,
  GetWorkspace,
  ListCommitments,
  ListMyRoles,
  ListPublishedBallots,
  ListPublishedReceipts,
  ListResultSignatures,
  ListWorkspaceAudit,
  ListWorkspaceElections,
  ListWorkspaces,
  PurgeExpiredSignIns,
  RequestSignInLink,
  ResultPermissions,
  ScheduledResults,
  SetColorScheme,
  SetLogo,
  SetResultsVisibility,
  SignResult,
  StartSession,
  VerifyAuditChain,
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
  voting: VotingServices;
}

export type ServicesFactory = (env: Bindings) => Services;
