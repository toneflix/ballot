import type { AccreditationPolicy } from './entities';

/** The policy an election uses until its managers set one. */
export const defaultPolicy = (electionId: string): AccreditationPolicy => ({
  electionId,
  methods: ['email_code', 'sms_code', 'id_review'],
  fallback: true,
  identityCheck: 'none',
  startsAt: null,
  endsAt: null,
  updatedAt: null,
});
