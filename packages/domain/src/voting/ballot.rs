use serde::{Deserialize, Serialize};

/// One office on the frozen ballot and the candidates standing for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OfficeDefinition {
    pub id: String,
    pub allow_abstain: bool,
    pub candidate_ids: Vec<String>,
}

/// The offices and candidates as they stood when voting opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BallotDefinition {
    pub offices: Vec<OfficeDefinition>,
}

/// A voter's pick for one office. No candidate means abstain.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Choice {
    pub office_id: String,
    pub candidate_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BallotError {
    UnknownOffice { office_id: String },
    DuplicateOffice { office_id: String },
    MissingOffice { office_id: String },
    UnknownCandidate { office_id: String },
    AbstainNotAllowed { office_id: String },
}

impl BallotDefinition {
    /// Checks one choice per office against the definition and returns the choices sorted by office id.
    pub fn validate(&self, choices: &[Choice]) -> Result<Vec<Choice>, BallotError> {
        let mut sorted = choices.to_vec();
        sorted.sort_by(|a, b| a.office_id.cmp(&b.office_id));

        for (index, choice) in sorted.iter().enumerate() {
            if index > 0 && sorted[index - 1].office_id == choice.office_id {
                return Err(BallotError::DuplicateOffice {
                    office_id: choice.office_id.clone(),
                });
            }

            let office = self
                .offices
                .iter()
                .find(|office| office.id == choice.office_id)
                .ok_or_else(|| BallotError::UnknownOffice {
                    office_id: choice.office_id.clone(),
                })?;

            match &choice.candidate_id {
                None if !office.allow_abstain => {
                    return Err(BallotError::AbstainNotAllowed {
                        office_id: office.id.clone(),
                    })
                }
                Some(candidate) if !office.candidate_ids.contains(candidate) => {
                    return Err(BallotError::UnknownCandidate {
                        office_id: office.id.clone(),
                    })
                }
                _ => {}
            }
        }

        if let Some(missing) = self
            .offices
            .iter()
            .find(|office| !sorted.iter().any(|choice| choice.office_id == office.id))
        {
            return Err(BallotError::MissingOffice {
                office_id: missing.id.clone(),
            });
        }

        Ok(sorted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn definition() -> BallotDefinition {
        BallotDefinition {
            offices: vec![
                OfficeDefinition {
                    id: "president".into(),
                    allow_abstain: true,
                    candidate_ids: vec!["a".into(), "b".into()],
                },
                OfficeDefinition {
                    id: "treasurer".into(),
                    allow_abstain: false,
                    candidate_ids: vec!["c".into()],
                },
            ],
        }
    }

    fn choice(office: &str, candidate: Option<&str>) -> Choice {
        Choice {
            office_id: office.into(),
            candidate_id: candidate.map(Into::into),
        }
    }

    #[test]
    fn accepts_one_choice_per_office_and_sorts_them() {
        let valid =
            definition().validate(&[choice("treasurer", Some("c")), choice("president", None)]);

        assert_eq!(
            valid,
            Ok(vec![
                choice("president", None),
                choice("treasurer", Some("c"))
            ])
        );
    }

    #[test]
    fn rejects_a_candidate_from_another_office() {
        let error = definition()
            .validate(&[
                choice("president", Some("c")),
                choice("treasurer", Some("c")),
            ])
            .unwrap_err();

        assert_eq!(
            error,
            BallotError::UnknownCandidate {
                office_id: "president".into()
            }
        );
    }

    #[test]
    fn rejects_missing_duplicate_and_unknown_offices() {
        let ballot = definition();

        assert!(matches!(
            ballot.validate(&[choice("president", Some("a"))]),
            Err(BallotError::MissingOffice { .. })
        ));
        assert!(matches!(
            ballot.validate(&[
                choice("president", Some("a")),
                choice("president", Some("b")),
                choice("treasurer", Some("c")),
            ]),
            Err(BallotError::DuplicateOffice { .. })
        ));
        assert!(matches!(
            ballot.validate(&[
                choice("president", Some("a")),
                choice("treasurer", Some("c")),
                choice("secretary", None),
            ]),
            Err(BallotError::UnknownOffice { .. })
        ));
    }

    #[test]
    fn rejects_abstaining_where_the_office_does_not_allow_it() {
        assert!(matches!(
            definition().validate(&[choice("president", Some("a")), choice("treasurer", None)]),
            Err(BallotError::AbstainNotAllowed { .. })
        ));
    }
}
