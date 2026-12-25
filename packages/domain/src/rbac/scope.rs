use serde::{Deserialize, Serialize};

use super::Permission;

/// The three tiers a role can be held at, widest first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScopeType {
    System,
    Workspace,
    Election,
}

/// The resource a permission question is about. An election carries its workspace so wider roles can reach it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Scope {
    System,
    Workspace {
        workspace_id: String,
    },
    Election {
        workspace_id: String,
        election_id: String,
    },
}

impl ScopeType {
    /// 0 for system, growing narrower: workspace 1, election 2.
    pub fn depth(self) -> u8 {
        match self {
            ScopeType::System => 0,
            ScopeType::Workspace => 1,
            ScopeType::Election => 2,
        }
    }

    /// The permission an actor needs to give access at this scope type.
    pub fn assigner_permission(self) -> Permission {
        match self {
            ScopeType::System => Permission::AssignSystemRoles,
            ScopeType::Workspace => Permission::AssignWorkspaceRoles,
            ScopeType::Election => Permission::AssignElectionRoles,
        }
    }
}

impl Scope {
    pub fn scope_type(&self) -> ScopeType {
        match self {
            Scope::System => ScopeType::System,
            Scope::Workspace { .. } => ScopeType::Workspace,
            Scope::Election { .. } => ScopeType::Election,
        }
    }

    pub fn workspace_id(&self) -> Option<&str> {
        match self {
            Scope::System => None,
            Scope::Workspace { workspace_id } | Scope::Election { workspace_id, .. } => {
                Some(workspace_id)
            }
        }
    }

    pub fn election_id(&self) -> Option<&str> {
        match self {
            Scope::Election { election_id, .. } => Some(election_id),
            _ => None,
        }
    }
}
