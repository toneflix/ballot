//! Role-based access control across the system, workspace and election scopes.

mod authorizer;
mod permission;
mod role;
mod scope;

pub use authorizer::{Authorizer, Decision, DenyReason, GrantRequest, UmpireQuorum};
pub use permission::Permission;
pub use role::{Role, RoleAssignment};
pub use scope::{Scope, ScopeType};
