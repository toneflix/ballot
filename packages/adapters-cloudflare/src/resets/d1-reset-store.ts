import type { ResetStore } from '@ballot/app';
import { ResetSql } from './reset-sql';

export class D1ResetStore implements ResetStore {
  constructor(private readonly db: D1Database) {}

  async clearElection(electionId: string): Promise<void> {
    await this.run(ResetSql.election(), electionId);
  }

  async clearWorkspace(workspaceId: string): Promise<void> {
    await this.run(ResetSql.workspace(), workspaceId);
  }

  async clearSystem(): Promise<void> {
    await this.db.batch(ResetSql.system().map((sql) => this.db.prepare(sql)));
  }

  private async run(statements: string[], id: string): Promise<void> {
    await this.db.batch(statements.map((sql) => this.db.prepare(sql).bind(id)));
  }
}
