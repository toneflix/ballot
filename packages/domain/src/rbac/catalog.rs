use serde::Serialize;

use super::{Permission, Role, ScopeType};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PermissionEntry {
    pub permission: Permission,
    pub scope_type: ScopeType,
    pub direct_only: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RoleEntry {
    pub role: Role,
    pub scope_type: ScopeType,
    pub permissions: Vec<Permission>,
}

/// Every permission and built-in role, for screens that build and explain roles.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AccessCatalog {
    pub permissions: Vec<PermissionEntry>,
    pub roles: Vec<RoleEntry>,
}

impl AccessCatalog {
    pub fn new() -> Self {
        let permissions = Permission::ALL
            .into_iter()
            .map(|permission| PermissionEntry {
                permission,
                scope_type: permission.scope_type(),
                direct_only: permission.is_direct_only(),
            });
        let roles = Role::ALL.into_iter().map(|role| RoleEntry {
            role,
            scope_type: role.scope_type(),
            permissions: role.permissions(),
        });

        Self {
            permissions: permissions.collect(),
            roles: roles.collect(),
        }
    }
}

impl Default for AccessCatalog {
    fn default() -> Self {
        Self::new()
    }
}
