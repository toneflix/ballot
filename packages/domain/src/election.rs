use serde::{Deserialize, Serialize};

/// Where an election is in its life. Each stage decides what organizers may still change.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ElectionStatus {
    Draft,
    Nomination,
    Accreditation,
    Open,
    Closed,
    Published,
}

/// What an election's status allows, shaped for the API.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ElectionRules {
    pub ballot_editable: bool,
    pub voter_list_editable: bool,
}

impl ElectionStatus {
    /// Offices and candidates freeze when voting opens.
    pub fn ballot_is_editable(self) -> bool {
        matches!(
            self,
            ElectionStatus::Draft | ElectionStatus::Nomination | ElectionStatus::Accreditation
        )
    }

    /// The voter list locks when accreditation opens; later changes are umpire-approved amendments.
    pub fn voter_list_is_editable(self) -> bool {
        matches!(self, ElectionStatus::Draft | ElectionStatus::Nomination)
    }

    pub fn rules(self) -> ElectionRules {
        ElectionRules {
            ballot_editable: self.ballot_is_editable(),
            voter_list_editable: self.voter_list_is_editable(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ballot_freezes_when_voting_opens() {
        assert!(ElectionStatus::Accreditation.ballot_is_editable());
        assert!(!ElectionStatus::Open.ballot_is_editable());
        assert!(!ElectionStatus::Published.ballot_is_editable());
    }

    #[test]
    fn voter_list_locks_when_accreditation_opens() {
        assert!(ElectionStatus::Nomination.voter_list_is_editable());
        assert!(!ElectionStatus::Accreditation.voter_list_is_editable());
    }

    #[test]
    fn serde_names_match_the_api_contract() {
        let status: ElectionStatus = serde_json::from_str(r#""accreditation""#).unwrap();

        assert_eq!(status, ElectionStatus::Accreditation);
        assert_eq!(
            serde_json::to_string(&ElectionStatus::Draft.rules()).unwrap(),
            r#"{"ballot_editable":true,"voter_list_editable":true}"#
        );
    }
}
