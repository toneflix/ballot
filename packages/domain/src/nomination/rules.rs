use serde::{Deserialize, Serialize};

/// Who may submit and second nominations for an election.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WhoCanNominate {
    /// Anyone on the voter list, confirmed with a one-time code.
    ListedVoters,
    /// Only voters who have already been accredited.
    AccreditedVoters,
    /// Anyone with the link; every nomination is screened by hand.
    Anyone,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NominationStatus {
    Open,
    Approved,
    Rejected,
    Withdrawn,
}

/// Where a nomination stands, derived from its status, seconds and the nominee's answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "stage", rename_all = "snake_case")]
pub enum Stage {
    AwaitingSeconders { missing: u32 },
    AwaitingNominee,
    ReadyForReview,
    Approved,
    Rejected,
    Withdrawn,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NominationError {
    SelfNomination,
    LimitReached,
    SelfSecond,
    AlreadySeconded,
    NotOpen,
    NotReady,
    InvalidRules,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct NominationFacts {
    pub status: NominationStatus,
    pub seconds: u32,
    pub accepted: bool,
}

/// What is known about someone trying to second a nomination.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SecondAttempt {
    pub is_nominator: bool,
    pub is_nominee: bool,
    pub already_seconded: bool,
}

/// The per-election nomination rules organizers set. Who may nominate is checked by the host,
/// which knows whether someone is listed or accredited.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct NominationRules {
    pub who: WhoCanNominate,
    pub seconders_required: u32,
    pub per_person_per_office: u32,
    pub allow_self: bool,
}

impl Default for NominationRules {
    fn default() -> Self {
        Self {
            who: WhoCanNominate::ListedVoters,
            seconders_required: 2,
            per_person_per_office: 1,
            allow_self: false,
        }
    }
}

impl NominationRules {
    pub const MAX_SECONDERS: u32 = 10;
    pub const MAX_PER_PERSON_PER_OFFICE: u32 = 10;

    pub fn validate(&self) -> Result<(), NominationError> {
        let seconders_ok = self.seconders_required <= Self::MAX_SECONDERS;
        let limit_ok = (1..=Self::MAX_PER_PERSON_PER_OFFICE).contains(&self.per_person_per_office);

        if seconders_ok && limit_ok {
            Ok(())
        } else {
            Err(NominationError::InvalidRules)
        }
    }

    /// Checks a new nomination against the rules, given how many the nominator already made for the office.
    pub fn check_new(
        &self,
        nominator_is_nominee: bool,
        made_for_office: u32,
    ) -> Result<(), NominationError> {
        if nominator_is_nominee && !self.allow_self {
            return Err(NominationError::SelfNomination);
        }
        if made_for_office >= self.per_person_per_office {
            return Err(NominationError::LimitReached);
        }

        Ok(())
    }

    pub fn check_second(
        &self,
        facts: NominationFacts,
        attempt: SecondAttempt,
    ) -> Result<(), NominationError> {
        if facts.status != NominationStatus::Open {
            return Err(NominationError::NotOpen);
        }
        if attempt.is_nominator || attempt.is_nominee {
            return Err(NominationError::SelfSecond);
        }
        if attempt.already_seconded {
            return Err(NominationError::AlreadySeconded);
        }

        Ok(())
    }

    pub fn stage(&self, facts: NominationFacts) -> Stage {
        match facts.status {
            NominationStatus::Approved => Stage::Approved,
            NominationStatus::Rejected => Stage::Rejected,
            NominationStatus::Withdrawn => Stage::Withdrawn,
            NominationStatus::Open if facts.seconds < self.seconders_required => {
                Stage::AwaitingSeconders {
                    missing: self.seconders_required - facts.seconds,
                }
            }
            NominationStatus::Open if !facts.accepted => Stage::AwaitingNominee,
            NominationStatus::Open => Stage::ReadyForReview,
        }
    }

    /// A manager may approve only a complete nomination, but may reject any open one.
    pub fn check_decision(
        &self,
        facts: NominationFacts,
        approve: bool,
    ) -> Result<(), NominationError> {
        match self.stage(facts) {
            Stage::ReadyForReview => Ok(()),
            Stage::AwaitingSeconders { .. } | Stage::AwaitingNominee if !approve => Ok(()),
            Stage::AwaitingSeconders { .. } | Stage::AwaitingNominee => {
                Err(NominationError::NotReady)
            }
            Stage::Approved | Stage::Rejected | Stage::Withdrawn => Err(NominationError::NotOpen),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn open(seconds: u32, accepted: bool) -> NominationFacts {
        NominationFacts {
            status: NominationStatus::Open,
            seconds,
            accepted,
        }
    }

    const STRANGER: SecondAttempt = SecondAttempt {
        is_nominator: false,
        is_nominee: false,
        already_seconded: false,
    };

    #[test]
    fn stages_follow_seconds_then_consent() {
        let rules = NominationRules::default();

        assert_eq!(
            rules.stage(open(1, true)),
            Stage::AwaitingSeconders { missing: 1 }
        );
        assert_eq!(rules.stage(open(2, false)), Stage::AwaitingNominee);
        assert_eq!(rules.stage(open(2, true)), Stage::ReadyForReview);
    }

    #[test]
    fn rejects_out_of_range_rules() {
        let rules = NominationRules::default();

        assert_eq!(rules.validate(), Ok(()));
        assert_eq!(
            NominationRules {
                per_person_per_office: 0,
                ..rules
            }
            .validate(),
            Err(NominationError::InvalidRules)
        );
    }

    #[test]
    fn blocks_self_nomination_unless_allowed() {
        let rules = NominationRules::default();

        assert_eq!(
            rules.check_new(true, 0),
            Err(NominationError::SelfNomination)
        );
        assert_eq!(
            NominationRules {
                allow_self: true,
                ..rules
            }
            .check_new(true, 0),
            Ok(())
        );
    }

    #[test]
    fn limits_nominations_per_person_per_office() {
        let rules = NominationRules::default();

        assert_eq!(rules.check_new(false, 0), Ok(()));
        assert_eq!(
            rules.check_new(false, 1),
            Err(NominationError::LimitReached)
        );
    }

    #[test]
    fn nominator_and_nominee_cannot_second() {
        let rules = NominationRules::default();
        let facts = open(0, false);

        assert_eq!(rules.check_second(facts, STRANGER), Ok(()));
        assert_eq!(
            rules.check_second(
                facts,
                SecondAttempt {
                    is_nominator: true,
                    ..STRANGER
                }
            ),
            Err(NominationError::SelfSecond)
        );
        assert_eq!(
            rules.check_second(
                facts,
                SecondAttempt {
                    already_seconded: true,
                    ..STRANGER
                }
            ),
            Err(NominationError::AlreadySeconded)
        );
    }

    #[test]
    fn only_complete_nominations_can_be_approved() {
        let rules = NominationRules::default();

        assert_eq!(
            rules.check_decision(open(1, true), true),
            Err(NominationError::NotReady)
        );
        assert_eq!(rules.check_decision(open(1, true), false), Ok(()));
        assert_eq!(rules.check_decision(open(2, true), true), Ok(()));
        assert_eq!(
            rules.check_decision(
                NominationFacts {
                    status: NominationStatus::Approved,
                    seconds: 2,
                    accepted: true
                },
                false
            ),
            Err(NominationError::NotOpen)
        );
    }
}
