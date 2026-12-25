import {
  CloudflareImportQueue,
  CloudflareStorageCleaner,
  D1AuditLog,
  D1AuditTrail,
  D1BrandingRepository,
  D1CandidateRepository,
  D1CustomRoleRepository,
  D1ElectionRepository,
  D1ElectionResultsRepository,
  D1ImportJobRepository,
  D1ImportRowRepository,
  D1MappingPresets,
  D1MemberRepository,
  D1MockElectionRepository,
  D1NominationSettingsRepository,
  D1OfficeRepository,
  D1ResetStore,
  D1RoleAssignmentRepository,
  D1SessionRepository,
  D1SignInLinkRepository,
  D1UserRepository,
  D1VoterListCounter,
  D1VoterListRepository,
  D1WorkspaceRepository,
  DurableBallotLedger,
  domainCore,
  R2FileStore,
  SystemClock,
  UuidV7,
  WasmAuditChainChecker,
  WasmAuthorizer,
  WasmElectionRulebook,
  WasmMemberNormalizer,
  WasmResultsCrypto,
} from '@ballot/adapters-cloudflare';
import {
  AccessControl,
  AccessRules,
  AddCandidate,
  type AppConfig,
  Authenticate,
  BallotEditor,
  CandidacyRules,
  CheckReceipt,
  CleanStorage,
  CloseElection,
  ColumnMapper,
  CreateElection,
  CreateMockElection,
  CreateWorkspace,
  ElectionCloser,
  ElectionFinder,
  ElectionStageMover,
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
  ImportAccess,
  ImportProblemReport,
  ImportSource,
  KeepBothPolicy,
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
  ManagedElection,
  ManageOffices,
  MapImport,
  MemberRegistry,
  MoveElectionStage,
  ProcessImportBatch,
  PublicResults,
  PurgeExpiredSignIns,
  RequestSignInLink,
  ResetData,
  ResetPolicy,
  ResolveElectionId,
  ResultPermissions,
  ResultsElections,
  ReviewImport,
  RevokeRole,
  ScheduledOpening,
  ScheduledResults,
  SetColorScheme,
  SetLogo,
  SetResultsVisibility,
  SignResult,
  StageChecks,
  StartImport,
  StartSession,
  UpdateElection,
  UpdateWorkspace,
  VerifyAuditChain,
  VoterList,
  WatchResults,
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
  const customRoles = new D1CustomRoleRepository(env.DB);
  const access = new AccessControl(assignments, authorizer);
  const accessRules = new AccessRules(customRoles);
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
  const results = new D1ElectionResultsRepository(env.DB);
  const resultsElections = new ResultsElections(elections, workspaces, results);
  const publicResults = new PublicResults(resultsElections);
  const managedElection = new ManagedElection(resultsElections, access);
  const ledger = new DurableBallotLedger(env.BALLOT_BOX);
  const voterCounter = new D1VoterListCounter(env.DB);
  const resultsCrypto = new WasmResultsCrypto(env.RESULT_SIGNING_KEY);
  const branding = new D1BrandingRepository(env.DB);
  const getBranding = new GetBranding(getWorkspace, branding);
  const closer = new ElectionCloser(resultsElections, results, ledger, audit, clock);
  const notifier = notifierConfig(env).forRequests(env.NOTIFICATIONS);
  const candidacy = new CandidacyRules(offices, candidates, members, assignments, rulebook);
  const stageChecks = new StageChecks(
    offices,
    voters,
    access,
    new D1NominationSettingsRepository(env.DB),
    clock,
    domainCore().minUmpires(),
  );
  const stageMover = new ElectionStageMover(elections, stageChecks, audit, clock);
  const addCandidate = new AddCandidate(finder, candidacy, candidates, audit, ids, clock);

  const mocks = new D1MockElectionRepository(env.DB);
  const cleaner = new CloudflareStorageCleaner(env.DB, env.FILES, env.BALLOT_BOX);
  const resetPolicy = new ResetPolicy(access, env.RESETS_ENABLED === '1');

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
      customRoles,
      access,
      accessRules,
      audit,
      ids,
      clock,
    ),
    revokeRole: new RevokeRole(assignments, access, accessRules, audit),
    customRoles: new ManageCustomRoles(getWorkspace, customRoles, access, audit, ids, clock),
    accessCatalog: () => access.catalog(),
    createElection: new CreateElection(getWorkspace, elections, access, audit, ids, clock),
    createMockElection: new CreateMockElection(
      getWorkspace,
      finder,
      elections,
      offices,
      candidates,
      mocks,
      normalizer,
      access,
      audit,
      ids,
      clock,
    ),
    getElection: new GetElection(finder, offices, candidates, voters, access, rulebook),
    resolveElectionId: new ResolveElectionId(elections),
    updateElection: new UpdateElection(finder, elections, rulebook, audit),
    moveElectionStage: new MoveElectionStage(finder, stageChecks, stageMover),
    scheduledOpening: new ScheduledOpening(elections, stageChecks, stageMover),
    getBallot: new GetBallot(finder, offices, candidates),
    manageOffices: new ManageOffices(editor, offices, audit, ids, clock),
    addCandidate,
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
    getElectionOverview: new GetElectionOverview(
      publicResults,
      results,
      ledger,
      voterCounter,
      resultsCrypto,
      getBranding,
    ),
    getLiveResults: new GetLiveResults(publicResults, ledger, voterCounter),
    getOfficialTallies: new GetOfficialTallies(managedElection, ledger, voterCounter, access),
    watchResults: new WatchResults(publicResults, ledger),
    listCommitments: new ListCommitments(publicResults, ledger),
    listPublishedBallots: new ListPublishedBallots(publicResults, ledger),
    listPublishedReceipts: new ListPublishedReceipts(publicResults, ledger),
    checkReceipt: new CheckReceipt(publicResults, ledger, resultsCrypto),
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
    setLogo: new SetLogo(getWorkspace, access, branding, files, getBranding, ids, audit),
    getLogo: new GetLogo(branding, files),
    resetData: new ResetData(resetPolicy, elections, getWorkspace, new D1ResetStore(env.DB), cleaner, audit),
    cleanStorage: new CleanStorage(cleaner),
    voting: buildVotingServices(env, {
      config,
      clock,
      ids,
      elections,
      workspaces,
      access,
      audit,
      notifier,
      candidacy,
      addCandidate,
      candidates,
      finder,
      mocks,
    }),
  };
}
