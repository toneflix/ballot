import type {
  Authenticate,
  EndSession,
  GetWorkspace,
  ListMyRoles,
  ListWorkspaceAudit,
  ListWorkspaceElections,
  ListWorkspaces,
  PurgeExpiredSignIns,
  RequestSignInLink,
  StartSession,
  VerifyAuditChain,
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
  voting: VotingServices;
}

export type ServicesFactory = (env: Bindings) => Services;
