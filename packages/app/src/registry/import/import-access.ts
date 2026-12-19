import type { AccessControl } from '../../access/access-control';
import { type Permission, Scopes } from '../../access/rbac';
import type { User } from '../../shared/entities';
import { NotFoundError } from '../../shared/errors';
import type { ImportJobRepository } from '../ports';
import type { ImportJob } from './entities';

/** Loads an import job for a user who holds `permission` in its workspace; anyone else gets not-found. */
export class ImportAccess {
  constructor(
    private readonly jobs: ImportJobRepository,
    private readonly access: AccessControl,
  ) {}

  async find(user: User, jobId: string, permission: Permission = 'run_imports'): Promise<ImportJob> {
    const job = await this.jobs.findById(jobId);
    if (!job || !(await this.access.can(user, permission, Scopes.workspace(job.workspaceId)))) {
      throw new NotFoundError('Import not found.');
    }

    return job;
  }
}
