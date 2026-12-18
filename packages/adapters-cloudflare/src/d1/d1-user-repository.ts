import type { User, UserRepository } from '@ballot/app';
import { toBool } from './rows';

interface UserRow {
  id: string;
  email: string;
  name: string;
  sample: number;
  created_at: string;
}

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  sample: toBool(row.sample),
  createdAt: row.created_at,
});

export class D1UserRepository implements UserRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();

    return row ? toUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();

    return row ? toUser(row) : null;
  }
}
