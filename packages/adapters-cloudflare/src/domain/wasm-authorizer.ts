import type { Authorizer, Decision, GrantRequest, Permission, RoleAssignment, Scope } from '@ballot/app';
import { domainCore } from './domain-core';

export class WasmAuthorizer implements Authorizer {
  decide(assignments: RoleAssignment[], permission: Permission, target: Scope): Decision {
    return JSON.parse(domainCore().decide(JSON.stringify({ assignments, permission, target })));
  }

  decideAcross(assignments: RoleAssignment[], permission: Permission, within: Scope): Decision {
    return JSON.parse(domainCore().decideAcross(JSON.stringify({ assignments, permission, within })));
  }

  permissionsAt(assignments: RoleAssignment[], target: Scope): Permission[] {
    return JSON.parse(domainCore().permissionsAt(JSON.stringify({ assignments, target })));
  }

  decideGrant(actor: RoleAssignment[], request: GrantRequest): Decision {
    return JSON.parse(domainCore().decideGrant(JSON.stringify({ actor, request })));
  }
}
