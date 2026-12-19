use serde::{Deserialize, Serialize};

use super::{Permission, Role, RoleAssignment, Scope, ScopeType};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DenyReason {
    ScopeMismatch,
    MissingPermission,
    CandidateConflict,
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

/// A request to assign `role` at `target`, with the facts the grant rules need about the grantee.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GrantRequest {
    pub role: Role,
    pub target: Scope,
    #[serde(default)]
    pub grantee_is_candidate: bool,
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

        let allowed = assignments
            .iter()
            .filter(|assignment| assignment.is_well_formed())
            .filter(|assignment| {
                assignment.covers(target)
                    || (permission.is_visible_from_below() && assignment.sits_inside(target))
            })
            .filter(|assignment| !permission.is_secret() || assignment.is_direct_on(target))
            .any(|assignment| assignment.role.grants(permission));

        Self::outcome(allowed)
    }

    /// Answers whether `permission` holds on every child of `within`, such as every election in a
    /// workspace. Only roles held at `within` or wider count, and secret permissions never do.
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

        let allowed = !permission.is_secret()
            && assignments
                .iter()
                .filter(|assignment| assignment.is_well_formed())
                .filter(|assignment| assignment.scope_type.depth() <= within.scope_type().depth())
                .filter(|assignment| assignment.covers(within))
                .any(|assignment| assignment.role.grants(permission));

        Self::outcome(allowed)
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

    pub fn decide_grant(&self, actor: &[RoleAssignment], request: &GrantRequest) -> Decision {
        if request.role.scope_type() != request.target.scope_type() {
            return Decision::Deny {
                reason: DenyReason::ScopeMismatch,
            };
        }

        if request.role.scope_type() == ScopeType::Election && request.grantee_is_candidate {
            return Decision::Deny {
                reason: DenyReason::CandidateConflict,
            };
        }

        self.decide(actor, request.role.assigner_permission(), &request.target)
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
            role: Role::Owner,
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
            role: Role::Owner,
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
            role: Role::Umpire,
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
            role: Role::Observer,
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
            (RoleAssignment::system(Role::SuperAdmin), false, false),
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
        assert_eq!(
            serde_json::to_string(&Decision::Deny {
                reason: DenyReason::MissingPermission
            })
            .unwrap(),
            r#"{"outcome":"deny","reason":"missing_permission"}"#
        );
    }
}
