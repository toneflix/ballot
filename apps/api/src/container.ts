import {
  D1AuditLog,
  D1AuditTrail,
  D1BrandingRepository,
  D1ElectionRepository,
  D1ElectionResultsRepository,
  D1RoleAssignmentRepository,
  D1SessionRepository,
  D1SignInLinkRepository,
  D1UserRepository,
  D1VoterListCounter,
  D1WorkspaceRepository,
  DurableBallotLedger,
  domainCore,
  LogNotifier,
  R2LogoStore,
  SystemClock,
  UuidV7,
  WasmAuditChainChecker,
  WasmAuthorizer,
  WasmResultsCrypto,
} from '@ballot/adapters-cloudflare';
import {
  AccessControl,
  type AppConfig,
  Authenticate,
  CheckReceipt,
  CloseElection,
  ElectionCloser,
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
  ManagedElection,
  PublicElection,
  PurgeExpiredSignIns,
  RequestSignInLink,
  ResultPermissions,
  ResultsElections,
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
import type { Services } from './services';

const authorizer = new WasmAuthorizer();

/** Environments whose logs may show sign-in links. */
const LOCAL_ENVIRONMENTS = new Set(['development', 'test']);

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
  const results = new D1ElectionResultsRepository(env.DB);
  const resultsElections = new ResultsElections(elections, workspaces, results);
  const publicElection = new PublicElection(resultsElections);
  const managedElection = new ManagedElection(resultsElections, access);
  const ledger = new DurableBallotLedger(env.BALLOT_BOX);
  const voters = new D1VoterListCounter(env.DB);
  const resultsCrypto = new WasmResultsCrypto(env.RESULT_SIGNING_KEY);
  const branding = new D1BrandingRepository(env.DB);
  const logos = new R2LogoStore(env.FILES);
  const getBranding = new GetBranding(getWorkspace, branding);
  const closer = new ElectionCloser(resultsElections, results, ledger, audit, clock);

  return {
    authenticate: new Authenticate(sessions, users, clock),
    requestSignInLink: new RequestSignInLink(
      users,
      links,
      new LogNotifier(LOCAL_ENVIRONMENTS.has(env.ENVIRONMENT)),
      audit,
      ids,
      clock,
      config,
    ),
    startSession: new StartSession(links, sessions, users, audit, ids, clock, config),
    endSession: new EndSession(sessions, audit),
    listMyRoles: new ListMyRoles(assignments),
    listWorkspaces: new ListWorkspaces(workspaces, access),
    getWorkspace,
    listWorkspaceElections: new ListWorkspaceElections(getWorkspace, elections, access),
    purgeExpiredSignIns: new PurgeExpiredSignIns(sessions, links, clock),
    listWorkspaceAudit: new ListWorkspaceAudit(getWorkspace, auditLog, access),
    verifyAuditChain: new VerifyAuditChain(getWorkspace, auditLog, new WasmAuditChainChecker(), access),
    getElectionOverview: new GetElectionOverview(publicElection, results, ledger, voters, resultsCrypto, getBranding),
    getLiveResults: new GetLiveResults(publicElection, ledger, voters),
    getOfficialTallies: new GetOfficialTallies(managedElection, ledger, voters, access),
    watchResults: new WatchResults(publicElection, ledger),
    listCommitments: new ListCommitments(publicElection, ledger),
    listPublishedBallots: new ListPublishedBallots(publicElection, ledger),
    listPublishedReceipts: new ListPublishedReceipts(publicElection, ledger),
    checkReceipt: new CheckReceipt(publicElection, ledger, resultsCrypto),
    closeElection: new CloseElection(managedElection, closer, access),
    listResultSignatures: new ListResultSignatures(managedElection, results),
    resultPermissions: new ResultPermissions(managedElection, access),
    signResult: new SignResult(
      managedElection,
      resultsElections,
      results,
      ledger,
      resultsCrypto,
      access,
      audit,
      clock,
      domainCore().minUmpires(),
    ),
    setResultsVisibility: new SetResultsVisibility(managedElection, results, access, audit),
    scheduledResults: new ScheduledResults(results, ledger, closer),
    getBranding,
    setColorScheme: new SetColorScheme(getWorkspace, access, branding, getBranding, audit),
    setLogo: new SetLogo(getWorkspace, access, branding, logos, getBranding, ids, audit),
    getLogo: new GetLogo(branding, logos),
  };
}
