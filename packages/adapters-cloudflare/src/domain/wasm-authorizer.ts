import type {
  AccessCatalog,
  Authorizer,
  Decision,
  GrantRequest,
  Permission,
  RoleAssignment,
  RoleDefinition,
  Scope,
} from '@ballot/app';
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

  decideDefinition(actor: RoleAssignment[], definition: RoleDefinition): Decision {
    return JSON.parse(domainCore().decideDefinition(JSON.stringify({ actor, definition })));
  }

  catalog(): AccessCatalog {
    return JSON.parse(domainCore().accessCatalog());
  }
}
