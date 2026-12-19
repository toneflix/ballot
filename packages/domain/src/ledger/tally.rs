use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::ballot::Ballot;

/// Votes for one candidate, or abstentions when `candidate_id` is `None`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub struct TallyRow {
    pub office_id: String,
    pub candidate_id: Option<String>,
    pub count: u64,
}

/// Recounts ballots into rows ordered by office, then candidate with abstentions first.
pub struct Tally {
    counts: BTreeMap<(String, Option<String>), u64>,
}

impl Tally {
    pub fn new() -> Self {
        Self {
            counts: BTreeMap::new(),
        }
    }

    /// Returns false, counting nothing, when the ballot names an office twice.
    pub fn add(&mut self, ballot: &Ballot) -> bool {
        if !ballot.is_well_formed() {
            return false;
        }

        for choice in &ballot.choices {
            *self
                .counts
                .entry((choice.office_id.clone(), choice.candidate_id.clone()))
                .or_insert(0) += 1;
        }

        true
    }

    pub fn rows(&self) -> Vec<TallyRow> {
        self.counts
            .iter()
            .map(|((office_id, candidate_id), count)| TallyRow {
                office_id: office_id.clone(),
                candidate_id: candidate_id.clone(),
                count: *count,
            })
            .collect()
    }

    /// Puts rows in canonical order and drops zeros, so two sources compare equal.
    pub fn normalize(mut rows: Vec<TallyRow>) -> Vec<TallyRow> {
        rows.retain(|row| row.count > 0);
        rows.sort();

        rows
    }
}

impl Default for Tally {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ledger::Choice;

    fn ballot(choices: &[(&str, Option<&str>)]) -> Ballot {
        Ballot {
            id: "b".into(),
            choices: choices
                .iter()
                .map(|(office, candidate)| Choice {
                    office_id: (*office).into(),
                    candidate_id: candidate.map(Into::into),
                })
                .collect(),
        }
    }

    #[test]
    fn counts_candidates_and_abstentions() {
        let mut tally = Tally::new();
        assert!(tally.add(&ballot(&[("o1", Some("a")), ("o2", None)])));
        assert!(tally.add(&ballot(&[("o1", Some("a")), ("o2", Some("b"))])));

        assert_eq!(
            tally.rows(),
            vec![
                TallyRow {
                    office_id: "o1".into(),
                    candidate_id: Some("a".into()),
                    count: 2
                },
                TallyRow {
                    office_id: "o2".into(),
                    candidate_id: None,
                    count: 1
                },
                TallyRow {
                    office_id: "o2".into(),
                    candidate_id: Some("b".into()),
                    count: 1
                },
            ]
        );
    }

    #[test]
    fn refuses_a_ballot_that_repeats_an_office() {
        let mut tally = Tally::new();

        assert!(!tally.add(&ballot(&[("o1", Some("a")), ("o1", Some("b"))])));
        assert!(tally.rows().is_empty());
    }

    #[test]
    fn normalize_matches_a_recount() {
        let mut tally = Tally::new();
        assert!(tally.add(&ballot(&[("o1", Some("a"))])));

        let stored = vec![
            TallyRow {
                office_id: "o1".into(),
                candidate_id: Some("z".into()),
                count: 0,
            },
            TallyRow {
                office_id: "o1".into(),
                candidate_id: Some("a".into()),
                count: 1,
            },
        ];

        assert_eq!(Tally::normalize(stored), tally.rows());
    }
}
