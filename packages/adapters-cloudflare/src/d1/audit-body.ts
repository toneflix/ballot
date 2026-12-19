/** The fields an audit hash covers. */
export interface AuditBodyFields {
  id: string;
  actor_id: string | null;
  workspace_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string;
}

/** The hashed form of an event. `workspace_id` joins it only when set, so older events keep their hashes. */
export class AuditBody {
  constructor(private readonly fields: AuditBodyFields) {}

  toJSON(): Record<string, unknown> {
    const { workspace_id, ...rest } = this.fields;

    return workspace_id === null ? rest : { ...rest, workspace_id };
  }
}
