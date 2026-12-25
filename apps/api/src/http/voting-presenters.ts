import type {
  AccreditationOverview,
  AccreditationPolicy,
  IdReviewView,
  NominationSettings,
  NominationStage,
  NominationSummary,
  NominationView,
  PublicElection,
  RosterEntry,
  SentCode,
} from '@ballot/app';

/** Turns voting-path results into the snake_case shapes the OpenAPI contract publishes. */
export const PresentVoting = {
  publicElection: ({ election, workspace, ...view }: PublicElection) => ({
    id: election.id,
    slug: election.slug,
    title: election.title,
    status: election.status,
    opens_at: election.opensAt,
    closes_at: election.closesAt,
    mock: election.mock,
    workspace: { name: workspace.name, slug: workspace.slug },
    accreditation_open: view.accreditationOpen,
    voting_open: view.votingOpen,
    identity_check: view.identityCheck,
    id_review: view.idReview,
    nominations: view.nominations
      ? {
          open: view.nominations.open,
          who: view.nominations.who,
          seconders_required: view.nominations.secondersRequired,
          opens_at: view.nominations.opensAt,
          closes_at: view.nominations.closesAt,
        }
      : null,
  }),

  sentCode: (sent: SentCode) => ({
    challenge_id: sent.challengeId,
    channel: sent.channel,
    sent_to: sent.sentTo,
    expires_at: sent.expiresAt,
    alternatives: sent.alternatives.map((alternative) => ({
      channel: alternative.channel,
      sent_to: alternative.sentTo,
    })),
    needs_id_review: sent.needsIdReview,
  }),

  idReview: (review: IdReviewView) => ({
    id: review.id,
    full_name: review.fullName,
    member_ref: review.memberRef,
    contact: review.contact,
    status: review.status,
    note: review.note,
    created_at: review.createdAt,
    reviewed_at: review.reviewedAt,
    match: review.entryId
      ? {
          entry_id: review.entryId,
          full_name: review.matchedName,
          member_ref: review.matchedRef,
          has_email: review.matchedHasEmail,
          has_phone: review.matchedHasPhone,
        }
      : null,
  }),

  policy: (policy: AccreditationPolicy) => ({
    methods: policy.methods,
    fallback: policy.fallback,
    identity_check: policy.identityCheck,
    starts_at: policy.startsAt,
    ends_at: policy.endsAt,
    updated_at: policy.updatedAt,
  }),

  overview: (overview: AccreditationOverview) => ({
    listed: overview.listed,
    accredited: overview.accredited,
    voted: overview.voted,
    pending_reviews: overview.pendingReviews,
  }),

  rosterEntry: (entry: RosterEntry) => ({
    id: entry.id,
    full_name: entry.fullName,
    member_ref: entry.externalRef,
    accreditation_method: entry.accreditationMethod,
    voted_on: entry.votedOn,
  }),

  publicNomination: (nomination: NominationView, stage: NominationStage, secondersRequired: number) => ({
    id: nomination.id,
    election_id: nomination.electionId,
    office: { id: nomination.officeId, title: nomination.officeTitle },
    nominee_name: nomination.nomineeName,
    nominator_name: nomination.nominatorName,
    reason: nomination.reason,
    statement: nomination.statement,
    seconds: nomination.seconds,
    seconders_required: secondersRequired,
    accepted: nomination.acceptedAt !== null,
    stage,
  }),

  nomination: (nomination: NominationView, stage: NominationStage, secondersRequired: number) => ({
    ...PresentVoting.publicNomination(nomination, stage, secondersRequired),
    nominator_entry_id: nomination.nominatorEntryId,
    decision_note: nomination.decisionNote,
    decided_at: nomination.decidedAt,
    candidate_id: nomination.candidateId,
    has_photo: nomination.photoKey !== null,
    created_at: nomination.createdAt,
  }),

  nominationSummary: ({ offices, ...counts }: NominationSummary) => ({
    ...counts,
    offices: offices.map((office) => ({ id: office.id, title: office.title })),
  }),

  nominationSettings: (settings: NominationSettings) => ({
    who: settings.who,
    seconders_required: settings.secondersRequired,
    per_person_per_office: settings.perPersonPerOffice,
    allow_self: settings.allowSelf,
    show_public: settings.showPublic,
    opens_at: settings.opensAt,
    closes_at: settings.closesAt,
    closed_at: settings.closedAt,
    updated_at: settings.updatedAt,
  }),
};
