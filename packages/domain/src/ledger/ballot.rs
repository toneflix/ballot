use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};

use super::hex;
use crate::canonical::canonical_json;

/// One office's choice on a ballot. `candidate_id` is `None` for an abstention.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Choice {
    pub office_id: String,
    pub candidate_id: Option<String>,
}

/// A cast ballot as it appears in the public log: a random id and its choices, nothing about the voter.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ballot {
    pub id: String,
    pub choices: Vec<Choice>,
}

impl Ballot {
    const DOMAIN: &'static [u8] = b"ballot-leaf\n";

    /// True when no office appears twice.
    pub fn is_well_formed(&self) -> bool {
        let mut offices: Vec<&str> = self
            .choices
            .iter()
            .map(|choice| choice.office_id.as_str())
            .collect();
        offices.sort_unstable();

        offices.windows(2).all(|pair| pair[0] != pair[1])
    }

    /// SHA-256 over the canonical ballot, with choices in office order so equal ballots hash the same.
    pub fn leaf_hash(&self) -> String {
        let mut choices = self.choices.clone();
        choices
            .sort_by(|a, b| (&a.office_id, &a.candidate_id).cmp(&(&b.office_id, &b.candidate_id)));

        let canonical = canonical_json(&json!({ "id": self.id, "choices": choices }));
        let mut hasher = Sha256::new();
        hasher.update(Self::DOMAIN);
        hasher.update(canonical.as_bytes());

        hex::encode(&hasher.finalize())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn choice(office: &str, candidate: Option<&str>) -> Choice {
        Choice {
            office_id: office.into(),
            candidate_id: candidate.map(Into::into),
        }
    }

    #[test]
    fn leaf_hash_ignores_choice_order() {
        let a = Ballot {
            id: "b1".into(),
            choices: vec![choice("o1", Some("c1")), choice("o2", None)],
        };
        let b = Ballot {
            id: "b1".into(),
            choices: vec![choice("o2", None), choice("o1", Some("c1"))],
        };

        assert_eq!(a.leaf_hash(), b.leaf_hash());
        assert_eq!(a.leaf_hash().len(), 64);
    }

    #[test]
    fn a_repeated_office_is_not_well_formed() {
        let ballot = Ballot {
            id: "b1".into(),
            choices: vec![choice("o1", Some("c1")), choice("o1", Some("c2"))],
        };

        assert!(!ballot.is_well_formed());
    }

    #[test]
    fn leaf_hash_changes_with_any_choice() {
        let a = Ballot {
            id: "b1".into(),
            choices: vec![choice("o1", Some("c1"))],
        };
        let b = Ballot {
            id: "b1".into(),
            choices: vec![choice("o1", Some("c2"))],
        };

        assert_ne!(a.leaf_hash(), b.leaf_hash());
    }
}
