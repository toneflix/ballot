use serde::{Deserialize, Serialize};

use super::ScopeType;

/// Every action the authorizer answers for. Roles are collections of these, and each can be granted on its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    CreateWorkspace,
    ViewSystemHealth,
    ViewSystemAudit,
    AssignSuperAdmin,
    AssignSystemRoles,
    ManageSystemRoles,
    ResetData,

    ViewWorkspaceProfile,
    ViewWorkspace,
    ReadWorkspaceSettings,
    ManageWorkspace,
    ViewWorkspaceAudit,
    AssignWorkspaceOwner,
    AssignWorkspaceRoles,
    ManageWorkspaceRoles,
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
    pub const ALL: [Permission; 34] = [
        Permission::CreateWorkspace,
        Permission::ViewSystemHealth,
        Permission::ViewSystemAudit,
        Permission::AssignSuperAdmin,
        Permission::AssignSystemRoles,
        Permission::ManageSystemRoles,
        Permission::ResetData,
        Permission::ViewWorkspaceProfile,
        Permission::ViewWorkspace,
        Permission::ReadWorkspaceSettings,
        Permission::ManageWorkspace,
        Permission::ViewWorkspaceAudit,
        Permission::AssignWorkspaceOwner,
        Permission::AssignWorkspaceRoles,
        Permission::ManageWorkspaceRoles,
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
            CreateWorkspace | ViewSystemHealth | ViewSystemAudit | AssignSuperAdmin
            | AssignSystemRoles | ManageSystemRoles | ResetData => ScopeType::System,
            ViewWorkspaceProfile
            | ViewWorkspace
            | ReadWorkspaceSettings
            | ManageWorkspace
            | ViewWorkspaceAudit
            | AssignWorkspaceOwner
            | AssignWorkspaceRoles
            | ManageWorkspaceRoles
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

    /// Umpire duties. They only count when held on the election itself, never inherited from a wider scope.
    pub fn is_direct_only(self) -> bool {
        matches!(self, Permission::ViewParticipation | Permission::SignResult)
    }

    /// True when a role or grant held at `scope_type` can carry this permission.
    pub fn can_be_held_at(self, scope_type: ScopeType) -> bool {
        if self.is_direct_only() {
            return scope_type == self.scope_type();
        }

        scope_type.depth() <= self.scope_type().depth()
    }

    /// Read access that comes with this permission, so it is usable when granted on its own.
    pub fn implied(self) -> &'static [Permission] {
        use Permission::*;

        match self {
            AssignWorkspaceOwner | AssignWorkspaceRoles | ManageWorkspaceRoles => &[ViewWorkspace],
            ManageWorkspace => &[ReadWorkspaceSettings],
            ManageRegistry | RunImports => &[ReadImportStatus],
            EditVoterList => &[ViewElection, ViewVoterList],
            ViewElection => &[],
            _ if self.scope_type() == ScopeType::Election => &[ViewElection],
            _ => &[],
        }
    }

    /// True when holding this permission also gives `other`.
    pub fn covers(self, other: Permission) -> bool {
        self == other || self.implied().contains(&other)
    }
}
