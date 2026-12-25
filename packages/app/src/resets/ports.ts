/** Clears stored data in bulk. Each call is one transaction that also queues the storage it orphans. */
export interface ResetStore {
  /** Returns the election to draft without its voting and nomination activity. Setup, voters and roles stay. */
  clearElection(electionId: string): Promise<void>;
  /** Removes the workspace's elections, registry and imports. The workspace, its roles and branding stay. */
  clearWorkspace(workspaceId: string): Promise<void>;
  /** Removes everything except users holding a system role. */
  clearSystem(): Promise<void>;
}

/** Ballot boxes and stored files left behind by a reset. */
export interface StorageCleaner {
  /** Deletes up to `limit` queued items. Returns how many went. */
  drain(limit: number): Promise<number>;
  /** Empties an election's ballot box and published commitments, leaving the box ready for new votes. */
  emptyBallotBox(electionId: string): Promise<void>;
}
