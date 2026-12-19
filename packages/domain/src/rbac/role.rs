use serde::{Deserialize, Serialize};

use super::{Permission, Scope, ScopeType};

/// The fixed MVP roles. Each belongs to exactly one scope type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    SuperAdmin,
    Support,
    Owner,
    Admin,
    Registrar,
    ElectionManager,
    Umpire,
    AccreditationOfficer,
    Observer,
}

const ELECTION_MANAGEMENT: [Permission; 8] = [
    Permission::ViewElection,
    Permission::AssignElectionRoles,
    Permission::EditBallot,
    Permission::RunNominations,
    Permission::SetAccreditationPolicy,
    Permission::OpenCloseElection,
    Permission::WatchTallies,
    Permission::ViewElectionAudit,
];

impl Role {
    pub const ALL: [Role; 9] = [
        Role::SuperAdmin,
        Role::Support,
        Role::Owner,
        Role::Admin,
        Role::Registrar,
        Role::ElectionManager,
        Role::Umpire,
        Role::AccreditationOfficer,
        Role::Observer,
    ];

    pub fn scope_type(self) -> ScopeType {
        match self {
            Role::SuperAdmin | Role::Support => ScopeType::System,
            Role::Owner | Role::Admin | Role::Registrar => ScopeType::Workspace,
            _ => ScopeType::Election,
        }
    }

    pub fn permissions(self) -> Vec<Permission> {
        use Permission::*;

        match self {
            Role::SuperAdmin => vec![
                CreateWorkspace,
                ViewSystemHealth,
                ViewSystemAudit,
                AssignSystemRoles,
                ViewWorkspace,
                AssignWorkspaceOwner,
                ViewElection,
            ],
            Role::Support => vec![
                ViewWorkspace,
                ReadWorkspaceSettings,
                ReadImportStatus,
                ViewElection,
            ],
            Role::Owner => [
                &[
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
                    ViewVoterList,
                    EditVoterList,
                ][..],
                &ELECTION_MANAGEMENT[..],
            ]
            .concat(),
            Role::Admin => [
                &[
                    ViewWorkspace,
                    ReadWorkspaceSettings,
                    ViewWorkspaceAudit,
                    AssignWorkspaceRoles,
                    CreateElection,
                    ManageRegistry,
                    RunImports,
                    ReadImportStatus,
                    ViewVoterList,
                    EditVoterList,
                ][..],
                &ELECTION_MANAGEMENT[..],
            ]
            .concat(),
            Role::Registrar => vec![
                ViewWorkspace,
                ReadWorkspaceSettings,
                ManageRegistry,
                RunImports,
                ReadImportStatus,
                ViewElection,
                ViewVoterList,
                EditVoterList,
            ],
            Role::ElectionManager => vec![
                ViewElection,
                ViewVoterList,
                EditBallot,
                RunNominations,
                SetAccreditationPolicy,
                OpenCloseElection,
                WatchTallies,
                ViewElectionAudit,
            ],
            Role::Umpire => vec![
                ViewElection,
                ViewVoterList,
                ViewAccreditation,
                ViewParticipation,
                ReviewIds,
                ApproveListAmendments,
                SignResult,
                WatchTallies,
                ViewElectionAudit,
            ],
            Role::AccreditationOfficer => vec![ViewElection, ViewVoterList, ReviewIds],
            Role::Observer => vec![ViewElection, WatchTallies, ViewElectionAudit],
        }
    }

    pub fn grants(self, permission: Permission) -> bool {
        permission == Permission::ViewWorkspaceProfile || self.permissions().contains(&permission)
    }

    /// The permission an actor needs to assign or remove this role.
    pub fn assigner_permission(self) -> Permission {
        match self.scope_type() {
            ScopeType::System => Permission::AssignSystemRoles,
            ScopeType::Workspace if self == Role::Owner => Permission::AssignWorkspaceOwner,
            ScopeType::Workspace => Permission::AssignWorkspaceRoles,
            ScopeType::Election => Permission::AssignElectionRoles,
        }
    }
}

/// A role held by a user at one scope, shaped like a `role_assignment` row.
/// `workspace_id` names the workspace an election-scoped role sits in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoleAssignment {
    pub role: Role,
    pub scope_type: ScopeType,
    pub scope_id: Option<String>,
    #[serde(default)]
    pub workspace_id: Option<String>,
}

impl RoleAssignment {
    pub fn system(role: Role) -> Self {
        Self {
            role,
            scope_type: ScopeType::System,
            scope_id: None,
            workspace_id: None,
        }
    }

    pub fn workspace(role: Role, workspace_id: impl Into<String>) -> Self {
        let workspace_id = workspace_id.into();

        Self {
            role,
            scope_type: ScopeType::Workspace,
            scope_id: Some(workspace_id.clone()),
            workspace_id: Some(workspace_id),
        }
    }

    pub fn election(
        role: Role,
        workspace_id: impl Into<String>,
        election_id: impl Into<String>,
    ) -> Self {
        Self {
            role,
            scope_type: ScopeType::Election,
            scope_id: Some(election_id.into()),
            workspace_id: Some(workspace_id.into()),
        }
    }

    /// True when the role matches its scope type and carries an id exactly when it needs one.
    pub fn is_well_formed(&self) -> bool {
        let needs_id = self.scope_type != ScopeType::System;

        self.role.scope_type() == self.scope_type && self.scope_id.is_some() == needs_id
    }

    /// True when the target is this assignment's scope or sits inside it.
    pub fn covers(&self, target: &Scope) -> bool {
        let id = self.scope_id.as_deref();

        match self.scope_type {
            ScopeType::System => true,
            ScopeType::Workspace => id.is_some() && target.workspace_id() == id,
            ScopeType::Election => id.is_some() && target.election_id() == id,
        }
    }

    /// True when this assignment is held on a narrower scope inside the target.
    pub fn sits_inside(&self, target: &Scope) -> bool {
        match target {
            Scope::System => self.scope_type != ScopeType::System,
            Scope::Workspace { workspace_id } => {
                self.scope_type == ScopeType::Election
                    && self.workspace_id.as_deref() == Some(workspace_id.as_str())
            }
            Scope::Election { .. } => false,
        }
    }

    /// True when the assignment is held on the target itself rather than inherited from a wider scope.
    pub fn is_direct_on(&self, target: &Scope) -> bool {
        self.scope_type == target.scope_type() && self.covers(target)
    }
}
