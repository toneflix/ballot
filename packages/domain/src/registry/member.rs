use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{Email, Phone, PhoneRegion};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    /// The row cannot be saved until it is fixed.
    Error,
    /// The row can be saved, but the voter will need help to accredit.
    Warning,
    /// The row was changed while cleaning it; shown so the admin can check.
    Notice,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IssueCode {
    NameMissing,
    NameTooLong,
    EmailInvalid,
    PhoneInvalid,
    ExternalRefTooLong,
    AttributeTooLong,
    TooManyAttributes,
    NoContact,
    PhoneReformatted,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Issue {
    pub code: IssueCode,
    pub field: &'static str,
    pub severity: Severity,
}

impl IssueCode {
    fn severity(self) -> Severity {
        match self {
            IssueCode::NoContact => Severity::Warning,
            IssueCode::PhoneReformatted => Severity::Notice,
            _ => Severity::Error,
        }
    }

    fn on(self, field: &'static str) -> Issue {
        Issue {
            code: self,
            field,
            severity: self.severity(),
        }
    }
}

/// A member as typed or imported, before cleaning.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemberInput {
    #[serde(default)]
    pub full_name: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub external_ref: Option<String>,
    #[serde(default)]
    pub attributes: BTreeMap<String, String>,
}

/// A member after cleaning, with every problem found. Saved only when no issue is an error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MemberRecord {
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub external_ref: Option<String>,
    pub attributes: BTreeMap<String, String>,
    pub issues: Vec<Issue>,
    pub valid: bool,
}

impl MemberRecord {
    pub const MAX_NAME_LENGTH: usize = 200;
    pub const MAX_EXTERNAL_REF_LENGTH: usize = 64;
    pub const MAX_ATTRIBUTES: usize = 20;
    pub const MAX_ATTRIBUTE_KEY_LENGTH: usize = 40;
    pub const MAX_ATTRIBUTE_VALUE_LENGTH: usize = 500;

    /// Trims and checks every field. Phones written nationally are read in `region`.
    pub fn normalize(input: &MemberInput, region: Option<PhoneRegion>) -> MemberRecord {
        let mut issues = Vec::new();

        let full_name = present(&input.full_name)
            .map(|name| name.split_whitespace().collect::<Vec<_>>().join(" "));
        match &full_name {
            None => issues.push(IssueCode::NameMissing.on("full_name")),
            Some(name) if name.chars().count() > Self::MAX_NAME_LENGTH => {
                issues.push(IssueCode::NameTooLong.on("full_name"))
            }
            _ => {}
        }

        let email = present(&input.email).and_then(|raw| {
            let parsed = Email::parse(raw).map(|email| email.as_str().to_string());
            if parsed.is_none() {
                issues.push(IssueCode::EmailInvalid.on("email"));
            }
            parsed
        });

        let phone = present(&input.phone).and_then(|raw| {
            let parsed = Phone::parse(raw, region).map(|phone| phone.as_str().to_string());
            match &parsed {
                None => issues.push(IssueCode::PhoneInvalid.on("phone")),
                Some(e164) if e164 != raw.trim() => {
                    issues.push(IssueCode::PhoneReformatted.on("phone"))
                }
                _ => {}
            }
            parsed
        });

        let external_ref = present(&input.external_ref).map(str::to_string);
        if external_ref
            .as_ref()
            .is_some_and(|value| value.chars().count() > Self::MAX_EXTERNAL_REF_LENGTH)
        {
            issues.push(IssueCode::ExternalRefTooLong.on("external_ref"));
        }

        let attributes: BTreeMap<String, String> = input
            .attributes
            .iter()
            .filter_map(|(key, value)| {
                let key = key.trim();
                let value = value.trim();
                (!key.is_empty() && !value.is_empty()).then(|| (key.to_string(), value.to_string()))
            })
            .collect();
        if attributes.len() > Self::MAX_ATTRIBUTES {
            issues.push(IssueCode::TooManyAttributes.on("attributes"));
        }
        if attributes.iter().any(|(key, value)| {
            key.chars().count() > Self::MAX_ATTRIBUTE_KEY_LENGTH
                || value.chars().count() > Self::MAX_ATTRIBUTE_VALUE_LENGTH
        }) {
            issues.push(IssueCode::AttributeTooLong.on("attributes"));
        }

        let has_error = issues.iter().any(|issue| issue.severity == Severity::Error);
        if !has_error && email.is_none() && phone.is_none() {
            issues.push(IssueCode::NoContact.on("contact"));
        }

        MemberRecord {
            full_name,
            email,
            phone,
            external_ref,
            attributes,
            valid: !has_error,
            issues,
        }
    }
}

fn present(value: &Option<String>) -> Option<&str> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn normalize(input: MemberInput) -> MemberRecord {
        MemberRecord::normalize(&input, PhoneRegion::find("NG"))
    }

    fn codes(record: &MemberRecord) -> Vec<IssueCode> {
        record.issues.iter().map(|issue| issue.code).collect()
    }

    #[test]
    fn a_clean_row_has_no_issues() {
        let record = normalize(MemberInput {
            full_name: Some("  Sample   Member 1 ".into()),
            email: Some("Member1@Example.com".into()),
            phone: Some("+2348030000001".into()),
            external_ref: Some(" OCHS-10-001 ".into()),
            attributes: BTreeMap::from([("House".into(), " Blue ".into())]),
        });

        assert!(record.valid);
        assert!(record.issues.is_empty());
        assert_eq!(record.full_name.as_deref(), Some("Sample Member 1"));
        assert_eq!(record.email.as_deref(), Some("member1@example.com"));
        assert_eq!(record.external_ref.as_deref(), Some("OCHS-10-001"));
        assert_eq!(record.attributes["House"], "Blue");
    }

    #[test]
    fn a_bad_email_without_a_phone_is_invalid() {
        let record = normalize(MemberInput {
            full_name: Some("Sample Member 2".into()),
            email: Some("member2@example".into()),
            ..Default::default()
        });

        assert!(!record.valid);
        assert_eq!(codes(&record), vec![IssueCode::EmailInvalid]);
    }

    #[test]
    fn a_national_phone_is_fixed_and_noted() {
        let record = normalize(MemberInput {
            full_name: Some("Sample Member 3".into()),
            phone: Some("0803 000 0003".into()),
            ..Default::default()
        });

        assert!(record.valid);
        assert_eq!(record.phone.as_deref(), Some("+2348030000003"));
        assert_eq!(codes(&record), vec![IssueCode::PhoneReformatted]);
    }

    #[test]
    fn no_contact_is_a_warning_for_umpire_review() {
        let record = normalize(MemberInput {
            full_name: Some("Sample Member 4".into()),
            ..Default::default()
        });

        assert!(record.valid);
        assert_eq!(record.issues[0].severity, Severity::Warning);
        assert_eq!(codes(&record), vec![IssueCode::NoContact]);
    }

    #[test]
    fn a_missing_name_is_an_error() {
        let record = normalize(MemberInput {
            email: Some("member5@example.com".into()),
            ..Default::default()
        });

        assert!(!record.valid);
        assert_eq!(codes(&record), vec![IssueCode::NameMissing]);
    }

    #[test]
    fn issues_serialize_with_api_names() {
        let record = normalize(MemberInput::default());

        assert_eq!(
            serde_json::to_string(&record.issues).unwrap(),
            r#"[{"code":"name_missing","field":"full_name","severity":"error"}]"#
        );
    }
}
