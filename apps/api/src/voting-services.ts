import {
  D1AccreditationPolicyRepository,
  D1AccreditationRepository,
  D1BallotSheetReader,
  D1IdReviewRepository,
  D1NominationRepository,
  D1NominationSettingsRepository,
  D1OtpChallengeRepository,
  D1VoterListReader,
  D1VoterPassRepository,
  DurableBallotBox,
  R2FileStore,
  TurnstileHumanCheck,
  WasmAccreditationRules,
  WasmBallotRules,
  WasmNominationRules,
} from '@ballot/adapters-cloudflare';
import {
  type AccessControl,
  AccreditationCalendar,
  AccreditationSettings,
  type AddCandidate,
  type AppConfig,
  type AuditTrail,
  type CandidacyRules,
  type CandidateRepository,
  CastBallot,
  type Clock,
  ElectionAccess,
  type ElectionFinder,
  type ElectionRepository,
  GetPublicElection,
  type IdGenerator,
  IdReviews,
  type MockElectionRepository,
  NominationDesk,
  NominationWindow,
  type Notifier,
  PurgeExpiredVoterSecrets,
  RequestCode,
  RunMockElection,
  UmpireConsole,
  VerifyCode,
  VoterNominations,
  VoterPasses,
  type WorkspaceRepository,
} from '@ballot/app';
import type { Bindings } from './env';
import { LOCAL_ENVIRONMENTS } from './notifier';

/** The accreditation, nomination and ballot box use cases. */
export interface VotingServices {
  publicElection: GetPublicElection;
  requestCode: RequestCode;
  verifyCode: VerifyCode;
  idReviews: IdReviews;
  accreditationSettings: AccreditationSettings;
  umpireConsole: UmpireConsole;
  castBallot: CastBallot;
  runMockElection: RunMockElection;
  voterNominations: VoterNominations;
  nominationDesk: NominationDesk;
  purgeExpiredVoterSecrets: PurgeExpiredVoterSecrets;
}

export interface SharedServices {
  config: AppConfig;
  clock: Clock;
  ids: IdGenerator;
  elections: ElectionRepository;
  workspaces: WorkspaceRepository;
  access: AccessControl;
  audit: AuditTrail;
  notifier: Notifier;
  candidacy: CandidacyRules;
  addCandidate: AddCandidate;
  candidates: CandidateRepository;
  finder: ElectionFinder;
  mocks: MockElectionRepository;
}

const accreditationRules = new WasmAccreditationRules();
const nominationRules = new WasmNominationRules();
const ballotRules = new WasmBallotRules();

/** Wires the voting path's Cloudflare adapters into its use cases. */
export function buildVotingServices(env: Bindings, shared: SharedServices): VotingServices {
  const { config, clock, ids, audit, notifier } = shared;

  const electionAccess = new ElectionAccess(shared.elections, shared.workspaces, shared.access);
  const voters = new D1VoterListReader(env.DB);
  const policies = new D1AccreditationPolicyRepository(env.DB);
  const challenges = new D1OtpChallengeRepository(env.DB);
  const passRepository = new D1VoterPassRepository(env.DB);
  const accreditations = new D1AccreditationRepository(env.DB);
  const reviews = new D1IdReviewRepository(env.DB);
  const nominationSettings = new D1NominationSettingsRepository(env.DB);
  const nominations = new D1NominationRepository(env.DB);
  const sheets = new D1BallotSheetReader(env.DB);
  const files = new R2FileStore(env.FILES);
  const box = new DurableBallotBox(env.BALLOT_BOX);
  const humans = new TurnstileHumanCheck(env.TURNSTILE_SECRET_KEY, LOCAL_ENVIRONMENTS.has(env.ENVIRONMENT));
  const calendar = new AccreditationCalendar(clock);
  const window = new NominationWindow(calendar);
  const passes = new VoterPasses(passRepository, ids, clock);

  return {
    publicElection: new GetPublicElection(electionAccess, policies, nominationSettings, calendar, window),
    requestCode: new RequestCode(
      electionAccess,
      voters,
      policies,
      nominationSettings,
      challenges,
      accreditationRules,
      calendar,
      window,
      humans,
      notifier,
      audit,
      ids,
      clock,
    ),
    verifyCode: new VerifyCode(
      challenges,
      accreditations,
      voters,
      shared.elections,
      policies,
      calendar,
      passes,
      accreditationRules,
      audit,
      ids,
      clock,
    ),
    idReviews: new IdReviews(
      electionAccess,
      reviews,
      voters,
      policies,
      accreditations,
      passes,
      files,
      calendar,
      humans,
      audit,
      ids,
      clock,
    ),
    accreditationSettings: new AccreditationSettings(electionAccess, policies, accreditationRules, audit, clock),
    umpireConsole: new UmpireConsole(electionAccess, voters, accreditations, reviews, box),
    castBallot: new CastBallot(
      electionAccess,
      passes,
      accreditations,
      voters,
      sheets,
      box,
      ballotRules,
      calendar,
      clock,
    ),
    runMockElection: new RunMockElection(shared.finder, shared.mocks, sheets, ballotRules, box, audit, ids, clock),
    voterNominations: new VoterNominations(
      electionAccess,
      nominationSettings,
      nominations,
      sheets,
      voters,
      accreditations,
      passes,
      files,
      humans,
      nominationRules,
      window,
      notifier,
      audit,
      ids,
      clock,
      config,
    ),
    nominationDesk: new NominationDesk(
      electionAccess,
      nominationSettings,
      nominations,
      sheets,
      shared.candidacy,
      shared.addCandidate,
      shared.candidates,
      nominationRules,
      audit,
      clock,
    ),
    purgeExpiredVoterSecrets: new PurgeExpiredVoterSecrets(challenges, passRepository, clock),
  };
}
