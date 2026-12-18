import {
  D1AuditLog,
  D1AuditTrail,
  D1ElectionRepository,
  D1RoleAssignmentRepository,
  D1SessionRepository,
  D1SignInLinkRepository,
  D1UserRepository,
  D1WorkspaceRepository,
  SystemClock,
  UuidV7,
  WasmAuditChainChecker,
  WasmAuthorizer,
} from '@ballot/adapters-cloudflare';
import {
  AccessControl,
  type AppConfig,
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
import { notifierConfig } from './notifier';
import type { Services } from './services';
import { buildVotingServices } from './voting-services';

const authorizer = new WasmAuthorizer();

/** Wires the Cloudflare adapters into the use cases. */
export function buildServices(env: Bindings): Services {
  if (!URL.canParse(env.APP_URL)) {
    throw new Error('APP_URL must be set to the app URL, such as https://ballot.example.org.');
  }

  const config: AppConfig = {
    appUrl: env.APP_URL,
    sessionTtlHours: Number(env.SESSION_TTL_HOURS),
    signInLinkTtlMinutes: Number(env.SIGN_IN_LINK_TTL_MINUTES),
    signInLinksPerHour: Number(env.SIGN_IN_LINKS_PER_HOUR),
  };

  const clock = new SystemClock();
  const ids = new UuidV7();
  const users = new D1UserRepository(env.DB);
  const sessions = new D1SessionRepository(env.DB);
  const links = new D1SignInLinkRepository(env.DB);
  const workspaces = new D1WorkspaceRepository(env.DB);
  const elections = new D1ElectionRepository(env.DB);
  const assignments = new D1RoleAssignmentRepository(env.DB);
  const audit = new D1AuditTrail(env.DB, ids, clock);
  const access = new AccessControl(assignments, authorizer);
  const getWorkspace = new GetWorkspace(workspaces, access);
  const auditLog = new D1AuditLog(env.DB);
  const notifier = notifierConfig(env).forRequests(env.NOTIFICATIONS);

  return {
    authenticate: new Authenticate(sessions, users, clock),
    requestSignInLink: new RequestSignInLink(users, links, notifier, audit, ids, clock, config),
    startSession: new StartSession(links, sessions, users, audit, ids, clock, config),
    endSession: new EndSession(sessions, audit),
    listMyRoles: new ListMyRoles(assignments),
    listWorkspaces: new ListWorkspaces(workspaces, access),
    getWorkspace,
    listWorkspaceElections: new ListWorkspaceElections(getWorkspace, elections, access),
    purgeExpiredSignIns: new PurgeExpiredSignIns(sessions, links, clock),
    listWorkspaceAudit: new ListWorkspaceAudit(getWorkspace, auditLog, access),
    verifyAuditChain: new VerifyAuditChain(getWorkspace, auditLog, new WasmAuditChainChecker(), access),
    voting: buildVotingServices(env, { config, clock, ids, elections, workspaces, access, audit, notifier }),
  };
}
