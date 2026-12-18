import type { Schemas } from '@ballot/api-client';
import { useOutletContext } from 'react-router';

export interface ElectionContext {
  view: Schemas['ElectionView'];
  workspace: Schemas['Workspace'];
  /** What the user may do in the workspace, such as managing the registry. */
  workspacePermissions: Schemas['Permission'][];
}

export const useElection = () => useOutletContext<ElectionContext>();

/** Roles held on a single election, in the order the roles screens show them. */
export const ELECTION_ROLES = ['election_manager', 'umpire', 'accreditation_officer', 'observer'] as const;
