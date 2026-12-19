//! Rules for the people a workspace knows about: how their names and contacts are cleaned and checked.

mod contact;
mod member;

pub use contact::{Email, Phone, PhoneRegion};
pub use member::{Issue, IssueCode, MemberInput, MemberRecord, Severity};
