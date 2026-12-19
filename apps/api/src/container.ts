import {
  CloudflareImportQueue,
  D1AuditLog,
  D1AuditTrail,
  D1CandidateRepository,
  D1ElectionRepository,
  D1ImportJobRepository,
  D1ImportRowRepository,
  D1MappingPresets,
  D1MemberRepository,
  D1OfficeRepository,
  D1RoleAssignmentRepository,
  D1SessionRepository,
  D1SignInLinkRepository,
  D1UserRepository,
  D1VoterListRepository,
  D1WorkspaceRepository,
  R2FileStore,
  SystemClock,
  UuidV7,
  WasmAuditChainChecker,
  WasmAuthorizer,
  WasmElectionRulebook,
  WasmMemberNormalizer,
} from '@ballot/adapters-cloudflare';
import {
  AccessControl,
  AddCandidate,
  type AppConfig,
  Authenticate,
  BallotEditor,
  CandidacyRules,
  ColumnMapper,
  CreateElection,
  CreateWorkspace,
  ElectionFinder,
  EndSession,
  GetBallot,
  GetElection,
  GetImport,
  GetWorkspace,
  GrantRole,
  ImportAccess,
  ImportProblemReport,
  ImportSource,
  KeepBothPolicy,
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
import { notifierConfig } from './notifier';
import type { Services } from './services';
import { buildVotingServices } from './voting-services';

const authorizer = new WasmAuthorizer();
const rulebook = new WasmElectionRulebook();
const normalizer = new WasmMemberNormalizer();
const mapper = new ColumnMapper();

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
  const offices = new D1OfficeRepository(env.DB);
  const candidates = new D1CandidateRepository(env.DB);
  const members = new D1MemberRepository(env.DB);
  const voters = new D1VoterListRepository(env.DB);
  const importJobs = new D1ImportJobRepository(env.DB);
  const importRows = new D1ImportRowRepository(env.DB);
  const presets = new D1MappingPresets(env.DB);
  const files = new R2FileStore(env.FILES);
  const importQueue = new CloudflareImportQueue(env.IMPORTS);
  const finder = new ElectionFinder(elections, access);
  const editor = new BallotEditor(finder, rulebook);
  const importAccess = new ImportAccess(importJobs, access);
  const keepBoth = new KeepBothPolicy(importRows);
  const importSource = new ImportSource(files);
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
    listSystemPermissions: new ListSystemPermissions(access),
    createWorkspace: new CreateWorkspace(workspaces, normalizer, access, audit, ids, clock),
    updateWorkspace: new UpdateWorkspace(getWorkspace, workspaces, normalizer, access, audit),
    memberNormalizer: normalizer,
    listRoleAssignments: new ListRoleAssignments(getWorkspace, finder, assignments, access),
    grantRole: new GrantRole(
      getWorkspace,
      elections,
      candidates,
      users,
      assignments,
      access,
      authorizer,
      audit,
      ids,
      clock,
    ),
    revokeRole: new RevokeRole(assignments, access, authorizer, audit),
    createElection: new CreateElection(getWorkspace, elections, access, audit, ids, clock),
    getElection: new GetElection(finder, offices, candidates, voters, assignments, rulebook),
    updateElection: new UpdateElection(finder, elections, rulebook, audit),
    getBallot: new GetBallot(finder, offices, candidates),
    manageOffices: new ManageOffices(editor, offices, audit, ids, clock),
    addCandidate: new AddCandidate(
      finder,
      new CandidacyRules(offices, candidates, members, assignments, rulebook),
      candidates,
      audit,
      ids,
      clock,
    ),
    manageCandidates: new ManageCandidates(editor, candidates, files, audit),
    memberRegistry: new MemberRegistry(getWorkspace, members, normalizer, access, audit, ids, clock),
    voterList: new VoterList(finder, voters, members, rulebook, audit, ids, clock),
    startImport: new StartImport(getWorkspace, finder, rulebook, importJobs, files, access, audit, ids, clock),
    getImport: new GetImport(importAccess, importSource, mapper, presets, access),
    mapImport: new MapImport(importAccess, importJobs, importSource, mapper, presets, importQueue, clock),
    reviewImport: new ReviewImport(
      importAccess,
      importJobs,
      importRows,
      keepBoth,
      workspaces,
      elections,
      rulebook,
      normalizer,
      importSource,
      importQueue,
      clock,
    ),
    listImports: new ListImports(getWorkspace, importJobs, access),
    importProblemReport: new ImportProblemReport(importAccess, importRows),
    processImportBatch: new ProcessImportBatch(
      importJobs,
      importRows,
      members,
      workspaces,
      elections,
      rulebook,
      importSource,
      mapper,
      normalizer,
      keepBoth,
      importQueue,
      audit,
      ids,
      clock,
    ),
    listWorkspaceAudit: new ListWorkspaceAudit(getWorkspace, auditLog, access),
    verifyAuditChain: new VerifyAuditChain(getWorkspace, auditLog, new WasmAuditChainChecker(), access),
    voting: buildVotingServices(env, { config, clock, ids, elections, workspaces, access, audit, notifier }),
  };
}
