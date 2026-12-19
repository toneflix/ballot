use serde::{Deserialize, Serialize};

use super::ScopeType;

/// Every action the authorizer answers for. Custom roles will be built from this same list.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    CreateWorkspace,
    ViewSystemHealth,
    ViewSystemAudit,
    AssignSystemRoles,

    ViewWorkspaceProfile,
    ViewWorkspace,
    ReadWorkspaceSettings,
    ManageWorkspace,
    ViewWorkspaceAudit,
    AssignWorkspaceOwner,
    AssignWorkspaceRoles,
    CreateElection,
    ManageRegistry,
    RunImports,
    ReadImportStatus,

    ViewElection,
    AssignElectionRoles,
    EditBallot,
    RunNominations,
    SetAccreditationPolicy,
    OpenCloseElection,
    ViewAccreditation,
    ViewParticipation,
    ReviewIds,
    ApproveListAmendments,
    SignResult,
    WatchTallies,
    ViewElectionAudit,
    ViewVoterList,
    EditVoterList,
}

impl Permission {
    pub const ALL: [Permission; 30] = [
        Permission::CreateWorkspace,
        Permission::ViewSystemHealth,
        Permission::ViewSystemAudit,
        Permission::AssignSystemRoles,
        Permission::ViewWorkspaceProfile,
        Permission::ViewWorkspace,
        Permission::ReadWorkspaceSettings,
        Permission::ManageWorkspace,
        Permission::ViewWorkspaceAudit,
        Permission::AssignWorkspaceOwner,
        Permission::AssignWorkspaceRoles,
        Permission::CreateElection,
        Permission::ManageRegistry,
        Permission::RunImports,
        Permission::ReadImportStatus,
        Permission::ViewElection,
        Permission::AssignElectionRoles,
        Permission::EditBallot,
        Permission::RunNominations,
        Permission::SetAccreditationPolicy,
        Permission::OpenCloseElection,
        Permission::ViewAccreditation,
        Permission::ViewParticipation,
        Permission::ReviewIds,
        Permission::ApproveListAmendments,
        Permission::SignResult,
        Permission::WatchTallies,
        Permission::ViewElectionAudit,
        Permission::ViewVoterList,
        Permission::EditVoterList,
    ];

    /// The scope a question about this permission must target.
    pub fn scope_type(self) -> ScopeType {
        use Permission::*;

        match self {
            CreateWorkspace | ViewSystemHealth | ViewSystemAudit | AssignSystemRoles => {
                ScopeType::System
            }
            ViewWorkspaceProfile
            | ViewWorkspace
            | ReadWorkspaceSettings
            | ManageWorkspace
            | ViewWorkspaceAudit
            | AssignWorkspaceOwner
            | AssignWorkspaceRoles
            | CreateElection
            | ManageRegistry
            | RunImports
            | ReadImportStatus => ScopeType::Workspace,
            _ => ScopeType::Election,
        }
    }

    /// Permissions that a role held on a narrower scope inside the target also grants.
    pub fn is_visible_from_below(self) -> bool {
        matches!(self, Permission::ViewWorkspaceProfile)
    }

    /// Secret permissions only count when the role is held on the election itself, never inherited.
    pub fn is_secret(self) -> bool {
        matches!(self, Permission::ViewParticipation)
    }
}
