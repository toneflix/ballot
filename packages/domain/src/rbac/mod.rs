//! Role-based access control across the system, workspace and election scopes.

mod authorizer;
mod catalog;
mod permission;
mod role;
mod scope;

pub use authorizer::{
    Authorizer, Decision, DenyReason, GrantRequest, RoleDefinition, UmpireQuorum,
};
pub use catalog::{AccessCatalog, PermissionEntry, RoleEntry};
pub use permission::Permission;
pub use role::{Access, CustomRole, Role, RoleAssignment};
pub use scope::{Scope, ScopeType};
