use serde::{Deserialize, Serialize};

use super::{Access, CustomRole, Permission, Role, RoleAssignment, Scope, ScopeType};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DenyReason {
    ScopeMismatch,
    MissingPermission,
    CandidateConflict,
    /// The actor would hand out a permission they neither hold nor could assign through a built-in role.
    ExceedsOwnAccess,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "outcome", rename_all = "snake_case")]
pub enum Decision {
    Allow,
    Deny { reason: DenyReason },
}

impl Decision {
    pub fn is_allowed(self) -> bool {
        self == Decision::Allow
    }
}

/// A request to give `access` at `target`, with the facts the grant rules need about the grantee.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GrantRequest {
    #[serde(flatten)]
    pub access: Access,
    pub target: Scope,
    #[serde(default)]
    pub grantee_is_candidate: bool,
}

/// A custom role to be saved. `owner` is the workspace it belongs to, or the system for a shared one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoleDefinition {
    pub owner: Scope,
    pub role: CustomRole,
}

/// The single authority for every permission question in the system.
#[derive(Debug, Default, Clone, Copy)]
pub struct Authorizer;

impl Authorizer {
    pub fn decide(
        &self,
        assignments: &[RoleAssignment],
        permission: Permission,
        target: &Scope,
    ) -> Decision {
        if permission.scope_type() != target.scope_type() {
            return Decision::Deny {
                reason: DenyReason::ScopeMismatch,
            };
        }

        let seen_from_below = permission.is_visible_from_below()
            && assignments
                .iter()
                .filter(|assignment| assignment.is_well_formed())
                .any(|assignment| {
                    assignment.sits_inside(target) && assignment.access.grants(permission)
                });

        Self::outcome(seen_from_below || self.holds(assignments, permission, target))
    }

    /// Answers whether `permission` holds on every child of `within`, such as every election in a
    /// workspace. Only access held at `within` or wider counts, and direct-only permissions never do.
    pub fn decide_across(
        &self,
        assignments: &[RoleAssignment],
        permission: Permission,
        within: &Scope,
    ) -> Decision {
        if permission.scope_type().depth() <= within.scope_type().depth() {
            return Decision::Deny {
                reason: DenyReason::ScopeMismatch,
            };
        }

        Self::outcome(self.holds(assignments, permission, within))
    }

    /// True when an assignment covering `place` grants the permission there and on everything inside it.
    fn holds(&self, assignments: &[RoleAssignment], permission: Permission, place: &Scope) -> bool {
        if permission.is_direct_only() && permission.scope_type() != place.scope_type() {
            return false;
        }

        assignments
            .iter()
            .filter(|assignment| assignment.is_well_formed() && assignment.covers(place))
            .filter(|assignment| !permission.is_direct_only() || assignment.is_direct_on(place))
            .any(|assignment| assignment.access.grants(permission))
    }

    /// True when the actor may pass `permission` on at `held_at` within `place`: they hold it themselves,
    /// or a built-in role they may assign there includes it.
    fn can_confer(
        &self,
        actor: &[RoleAssignment],
        permission: Permission,
        place: &Scope,
        held_at: ScopeType,
    ) -> bool {
        self.holds(actor, permission, place)
            || Role::ALL
                .into_iter()
                .filter(|role| role.scope_type() == held_at && role.grants(permission))
                .any(|role| self.holds(actor, role.assigner_permission(), place))
    }

    fn can_confer_all(
        &self,
        actor: &[RoleAssignment],
        permissions: &[Permission],
        place: &Scope,
        held_at: ScopeType,
    ) -> bool {
        permissions
            .iter()
            .all(|permission| self.can_confer(actor, *permission, place, held_at))
    }

    fn outcome(allowed: bool) -> Decision {
        if allowed {
            Decision::Allow
        } else {
            Decision::Deny {
                reason: DenyReason::MissingPermission,
            }
        }
    }

    /// Lists every permission the assignments give at `target`, in `Permission::ALL` order.
    pub fn permissions_at(
        &self,
        assignments: &[RoleAssignment],
        target: &Scope,
    ) -> Vec<Permission> {
        Permission::ALL
            .into_iter()
            .filter(|permission| self.decide(assignments, *permission, target).is_allowed())
            .collect()
    }

    /// Answers whether the actor may give, or take away, the requested access.
    pub fn decide_grant(&self, actor: &[RoleAssignment], request: &GrantRequest) -> Decision {
        let held_at = request.target.scope_type();
        if !request.access.can_be_held_at(held_at) {
            return Decision::Deny {
                reason: DenyReason::ScopeMismatch,
            };
        }

        if held_at == ScopeType::Election && request.grantee_is_candidate {
            return Decision::Deny {
                reason: DenyReason::CandidateConflict,
            };
        }

        let (assigner, permissions) = match &request.access {
            Access::Role(role) => (role.assigner_permission(), &[][..]),
            Access::CustomRole(role) => (held_at.assigner_permission(), &role.permissions[..]),
            Access::Permission(permission) => (
                held_at.assigner_permission(),
                std::slice::from_ref(permission),
            ),
        };

        self.decide_conferral(actor, assigner, permissions, &request.target, held_at)
    }

    /// Answers whether the actor may save a custom role with these permissions.
    pub fn decide_definition(
        &self,
        actor: &[RoleAssignment],
        definition: &RoleDefinition,
    ) -> Decision {
        let RoleDefinition { owner, role } = definition;
        let manager = match owner {
            Scope::System => Permission::ManageSystemRoles,
            Scope::Workspace { .. } => Permission::ManageWorkspaceRoles,
            Scope::Election { .. } => {
                return Decision::Deny {
                    reason: DenyReason::ScopeMismatch,
                };
            }
        };

        if role.scope_type.depth() < owner.scope_type().depth() || !role.is_well_formed() {
            return Decision::Deny {
                reason: DenyReason::ScopeMismatch,
            };
        }

        self.decide_conferral(actor, manager, &role.permissions, owner, role.scope_type)
    }

    fn decide_conferral(
        &self,
        actor: &[RoleAssignment],
        required: Permission,
        permissions: &[Permission],
        place: &Scope,
        held_at: ScopeType,
    ) -> Decision {
        if !self.holds(actor, required, place) {
            return Decision::Deny {
                reason: DenyReason::MissingPermission,
            };
        }

        if !self.can_confer_all(actor, permissions, place, held_at) {
            return Decision::Deny {
                reason: DenyReason::ExceedsOwnAccess,
            };
        }

        Decision::Allow
    }
}

/// Umpire thresholds: an election cannot open, nor a result become official, below these.
pub struct UmpireQuorum;

impl UmpireQuorum {
    pub const MIN_UMPIRES: u32 = 2;
    pub const MIN_RESULT_SIGNATURES: u32 = 2;

    pub fn can_open(umpire_count: u32) -> bool {
        umpire_count >= Self::MIN_UMPIRES
    }

    pub fn result_is_official(signature_count: u32) -> bool {
        signature_count >= Self::MIN_RESULT_SIGNATURES
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WS: &str = "ws-1";
    const OTHER_WS: &str = "ws-2";
    const EL: &str = "el-1";

    fn workspace() -> Scope {
        Scope::Workspace {
            workspace_id: WS.into(),
        }
    }

    fn election() -> Scope {
        Scope::Election {
            workspace_id: WS.into(),
            election_id: EL.into(),
        }
    }

    fn allowed(assignments: &[RoleAssignment], permission: Permission, target: &Scope) -> bool {
        Authorizer
            .decide(assignments, permission, target)
            .is_allowed()
    }

    #[test]
    fn every_role_permission_matches_a_scope_at_or_below_the_role() {
        for role in Role::ALL {
            for permission in role.permissions() {
                if permission.is_visible_from_below() {
                    continue;
                }

                assert!(
                    permission.scope_type().depth() >= role.scope_type().depth(),
                    "{role:?} holds {permission:?} above its scope"
                );
            }
        }
    }

    #[test]
    fn workspace_owner_manages_elections_in_their_workspace_only() {
        let owner = [RoleAssignment::workspace(Role::Owner, WS)];
        let elsewhere = Scope::Election {
            workspace_id: OTHER_WS.into(),
            election_id: "el-9".into(),
        };

        assert!(allowed(&owner, Permission::EditBallot, &election()));
        assert!(!allowed(&owner, Permission::EditBallot, &elsewhere));
    }

    #[test]
    fn participation_is_never_inherited() {
        let owner = [RoleAssignment::workspace(Role::Owner, WS)];
        let super_admin = [RoleAssignment::system(Role::SuperAdmin)];
        let umpire = [RoleAssignment::election(Role::Umpire, WS, EL)];

        assert!(!allowed(&owner, Permission::ViewParticipation, &election()));
        assert!(!allowed(
            &super_admin,
            Permission::ViewParticipation,
            &election()
        ));
        assert!(allowed(&umpire, Permission::ViewParticipation, &election()));
    }

    #[test]
    fn umpire_on_one_election_cannot_see_another() {
        let umpire = [RoleAssignment::election(Role::Umpire, WS, "el-2")];

        assert!(!allowed(
            &umpire,
            Permission::ViewParticipation,
            &election()
        ));
    }

    #[test]
    fn permission_must_target_its_own_scope() {
        let super_admin = [RoleAssignment::system(Role::SuperAdmin)];

        assert_eq!(
            Authorizer.decide(&super_admin, Permission::CreateWorkspace, &workspace()),
            Decision::Deny {
                reason: DenyReason::ScopeMismatch
            }
        );
        assert!(allowed(
            &super_admin,
            Permission::CreateWorkspace,
            &Scope::System
        ));
    }

    #[test]
    fn malformed_assignments_grant_nothing() {
        let wrong_scope = RoleAssignment {
            access: Role::Owner.into(),
            scope_type: ScopeType::System,
            scope_id: None,
            workspace_id: None,
        };

        assert!(!allowed(
            &[wrong_scope],
            Permission::ViewWorkspace,
            &workspace()
        ));
    }

    #[test]
    fn support_reads_but_cannot_change() {
        let support = [RoleAssignment::system(Role::Support)];

        assert!(allowed(
            &support,
            Permission::ReadWorkspaceSettings,
            &workspace()
        ));
        assert!(!allowed(
            &support,
            Permission::ManageWorkspace,
            &workspace()
        ));
        assert!(!allowed(&support, Permission::ManageRegistry, &workspace()));
    }

    #[test]
    fn only_owners_and_super_admins_assign_owners() {
        let owner_grant = GrantRequest {
            access: Role::Owner.into(),
            target: workspace(),
            grantee_is_candidate: false,
        };

        for (actor, expected) in [
            (RoleAssignment::system(Role::SuperAdmin), true),
            (RoleAssignment::workspace(Role::Owner, WS), true),
            (RoleAssignment::workspace(Role::Admin, WS), false),
            (RoleAssignment::system(Role::Support), false),
        ] {
            assert_eq!(
                Authorizer
                    .decide_grant(std::slice::from_ref(&actor), &owner_grant)
                    .is_allowed(),
                expected,
                "{actor:?}"
            );
        }
    }

    #[test]
    fn candidates_cannot_hold_election_roles() {
        let admin = [RoleAssignment::workspace(Role::Admin, WS)];
        let request = GrantRequest {
            access: Role::Umpire.into(),
            target: election(),
            grantee_is_candidate: true,
        };

        assert_eq!(
            Authorizer.decide_grant(&admin, &request),
            Decision::Deny {
                reason: DenyReason::CandidateConflict
            }
        );
    }

    #[test]
    fn election_managers_cannot_assign_election_roles() {
        let manager = [RoleAssignment::election(Role::ElectionManager, WS, EL)];
        let request = GrantRequest {
            access: Role::Observer.into(),
            target: election(),
            grantee_is_candidate: false,
        };

        assert!(!Authorizer.decide_grant(&manager, &request).is_allowed());
    }

    #[test]
    fn election_roles_reveal_only_their_workspace_profile() {
        let umpire = [RoleAssignment::election(Role::Umpire, WS, EL)];
        let other = Scope::Workspace {
            workspace_id: OTHER_WS.into(),
        };

        assert!(allowed(
            &umpire,
            Permission::ViewWorkspaceProfile,
            &workspace()
        ));
        assert!(!allowed(&umpire, Permission::ViewWorkspaceProfile, &other));
        assert!(!allowed(&umpire, Permission::ViewWorkspace, &workspace()));
    }

    #[test]
    fn decide_across_counts_only_wider_roles() {
        let owner = [RoleAssignment::workspace(Role::Owner, WS)];
        let umpire = [RoleAssignment::election(Role::Umpire, WS, EL)];
        let super_admin = [RoleAssignment::system(Role::SuperAdmin)];
        let across =
            |a: &[RoleAssignment], p, s: &Scope| Authorizer.decide_across(a, p, s).is_allowed();

        assert!(across(&owner, Permission::ViewElection, &workspace()));
        assert!(!across(&owner, Permission::ViewParticipation, &workspace()));
        assert!(!across(&umpire, Permission::ViewElection, &workspace()));
        assert!(across(
            &super_admin,
            Permission::ViewWorkspace,
            &Scope::System
        ));
        assert!(!across(&owner, Permission::ViewWorkspace, &Scope::System));
    }

    #[test]
    fn only_workspace_registry_roles_edit_the_voter_list() {
        for (actor, can_view, can_edit) in [
            (RoleAssignment::workspace(Role::Registrar, WS), true, true),
            (RoleAssignment::workspace(Role::Admin, WS), true, true),
            (
                RoleAssignment::election(Role::ElectionManager, WS, EL),
                true,
                false,
            ),
            (RoleAssignment::election(Role::Umpire, WS, EL), true, false),
            (
                RoleAssignment::election(Role::Observer, WS, EL),
                false,
                false,
            ),
            (RoleAssignment::system(Role::SuperAdmin), true, true),
            (RoleAssignment::system(Role::Support), false, false),
        ] {
            let actor = std::slice::from_ref(&actor);

            assert_eq!(
                allowed(actor, Permission::ViewVoterList, &election()),
                can_view,
                "{actor:?}"
            );
            assert_eq!(
                allowed(actor, Permission::EditVoterList, &election()),
                can_edit,
                "{actor:?}"
            );
        }
    }

    fn custom(scope_type: ScopeType, permissions: &[Permission]) -> CustomRole {
        CustomRole {
            scope_type,
            permissions: permissions.to_vec(),
        }
    }

    fn grant(actor: &RoleAssignment, access: impl Into<Access>, target: Scope) -> Decision {
        Authorizer.decide_grant(
            std::slice::from_ref(actor),
            &GrantRequest {
                access: access.into(),
                target,
                grantee_is_candidate: false,
            },
        )
    }

    fn denied(reason: DenyReason) -> Decision {
        Decision::Deny { reason }
    }

    #[test]
    fn super_admins_control_everything_but_umpire_duties() {
        let super_admin = [RoleAssignment::system(Role::SuperAdmin)];

        for permission in Permission::ALL {
            let target = match permission.scope_type() {
                ScopeType::System => Scope::System,
                ScopeType::Workspace => workspace(),
                ScopeType::Election => election(),
            };

            assert_eq!(
                allowed(&super_admin, permission, &target),
                !permission.is_direct_only(),
                "{permission:?}"
            );
        }
    }

    #[test]
    fn single_permissions_work_on_their_own_scope() {
        let editor = [RoleAssignment::election(Permission::EditBallot, WS, EL)];
        let across = [RoleAssignment::workspace(Permission::EditBallot, WS)];

        assert!(allowed(&editor, Permission::EditBallot, &election()));
        assert!(allowed(&editor, Permission::ViewElection, &election()));
        assert!(allowed(
            &editor,
            Permission::ViewWorkspaceProfile,
            &workspace()
        ));
        assert!(!allowed(
            &editor,
            Permission::OpenCloseElection,
            &election()
        ));
        assert!(allowed(&across, Permission::EditBallot, &election()));
        assert!(Authorizer
            .decide_across(&across, Permission::ViewElection, &workspace())
            .is_allowed());
    }

    #[test]
    fn custom_roles_grant_only_their_permissions() {
        let role = custom(
            ScopeType::Workspace,
            &[Permission::RunImports, Permission::EditVoterList],
        );
        let holder = [RoleAssignment::workspace(role, WS)];

        assert!(allowed(&holder, Permission::RunImports, &workspace()));
        assert!(allowed(&holder, Permission::ViewVoterList, &election()));
        assert!(!allowed(&holder, Permission::ManageRegistry, &workspace()));
        assert!(!allowed(&holder, Permission::EditBallot, &election()));
    }

    #[test]
    fn umpire_duties_cannot_be_held_above_an_election() {
        let role = custom(ScopeType::Workspace, &[Permission::ViewParticipation]);
        let holder = [
            RoleAssignment::workspace(role.clone(), WS),
            RoleAssignment::workspace(Permission::SignResult, WS),
        ];
        let owner = RoleAssignment::workspace(Role::Owner, WS);

        assert!(!allowed(
            &holder,
            Permission::ViewParticipation,
            &election()
        ));
        assert!(!allowed(&holder, Permission::SignResult, &election()));
        assert_eq!(
            grant(&owner, role, workspace()),
            denied(DenyReason::ScopeMismatch)
        );
        assert_eq!(
            grant(&owner, Permission::SignResult, election()),
            Decision::Allow
        );
    }

    #[test]
    fn nobody_grants_more_than_they_could_assign() {
        let admin = RoleAssignment::workspace(Role::Admin, WS);
        let owner = RoleAssignment::workspace(Role::Owner, WS);

        for permission in [
            Permission::ManageWorkspace,
            Permission::AssignWorkspaceOwner,
        ] {
            assert_eq!(
                grant(&admin, permission, workspace()),
                denied(DenyReason::ExceedsOwnAccess)
            );
            assert_eq!(
                grant(
                    &admin,
                    custom(ScopeType::Workspace, &[permission]),
                    workspace()
                ),
                denied(DenyReason::ExceedsOwnAccess)
            );
            assert_eq!(grant(&owner, permission, workspace()), Decision::Allow);
        }
        assert_eq!(
            grant(&admin, Permission::RunImports, workspace()),
            Decision::Allow
        );
    }

    #[test]
    fn assigning_system_roles_does_not_reach_super_admin() {
        let assigner = RoleAssignment::system(Permission::AssignSystemRoles);

        assert_eq!(
            grant(&assigner, Role::Support, Scope::System),
            Decision::Allow
        );
        assert_eq!(
            grant(&assigner, Role::SuperAdmin, Scope::System),
            denied(DenyReason::MissingPermission)
        );
        assert_eq!(
            grant(&assigner, Permission::AssignSuperAdmin, Scope::System),
            denied(DenyReason::ExceedsOwnAccess)
        );
    }

    #[test]
    fn custom_roles_stay_within_their_owner_and_author() {
        let define = |actor: &RoleAssignment, owner: Scope, role: CustomRole| {
            Authorizer
                .decide_definition(std::slice::from_ref(actor), &RoleDefinition { owner, role })
        };
        let admin = RoleAssignment::workspace(Role::Admin, WS);
        let registrar = RoleAssignment::workspace(Role::Registrar, WS);
        let super_admin = RoleAssignment::system(Role::SuperAdmin);
        let counter = custom(
            ScopeType::Election,
            &[Permission::WatchTallies, Permission::SignResult],
        );
        let system_role = custom(ScopeType::System, &[Permission::CreateWorkspace]);

        assert_eq!(
            define(&admin, workspace(), counter.clone()),
            Decision::Allow
        );
        assert_eq!(
            define(&super_admin, Scope::System, counter.clone()),
            Decision::Allow
        );
        assert_eq!(
            define(&admin, Scope::System, counter.clone()),
            denied(DenyReason::MissingPermission)
        );
        assert_eq!(
            define(&registrar, workspace(), counter),
            denied(DenyReason::MissingPermission)
        );
        assert_eq!(
            define(&super_admin, workspace(), system_role.clone()),
            denied(DenyReason::ScopeMismatch)
        );
        assert_eq!(
            define(&super_admin, Scope::System, system_role),
            Decision::Allow
        );
        assert_eq!(
            define(
                &admin,
                workspace(),
                custom(ScopeType::Workspace, &[Permission::ManageWorkspace])
            ),
            denied(DenyReason::ExceedsOwnAccess)
        );
    }

    #[test]
    fn umpire_quorum_needs_two() {
        assert!(!UmpireQuorum::can_open(1));
        assert!(UmpireQuorum::can_open(2));
        assert!(!UmpireQuorum::result_is_official(1));
        assert!(UmpireQuorum::result_is_official(2));
    }

    #[test]
    fn serde_names_match_the_api_contract() {
        let assignment: RoleAssignment = serde_json::from_str(
            r#"{"role":"accreditation_officer","scope_type":"election","scope_id":"el-1","workspace_id":"ws-1"}"#,
        )
        .unwrap();

        assert_eq!(
            assignment,
            RoleAssignment::election(Role::AccreditationOfficer, WS, EL)
        );
        let custom_role: RoleAssignment = serde_json::from_str(
            r#"{"custom_role":{"scope_type":"workspace","permissions":["run_imports"]},"scope_type":"workspace","scope_id":"ws-1","workspace_id":"ws-1"}"#,
        )
        .unwrap();

        assert_eq!(
            custom_role,
            RoleAssignment::workspace(custom(ScopeType::Workspace, &[Permission::RunImports]), WS)
        );
        assert_eq!(
            serde_json::to_string(&Decision::Deny {
                reason: DenyReason::MissingPermission
            })
            .unwrap(),
            r#"{"outcome":"deny","reason":"missing_permission"}"#
        );
    }
}
