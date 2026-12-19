//! Candidate nominations before an election: who may nominate, seconding, consent and review.

mod rules;

pub use rules::{
    NominationError, NominationFacts, NominationRules, NominationStatus, SecondAttempt, Stage,
    WhoCanNominate,
};
