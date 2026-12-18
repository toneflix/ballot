import type { Schemas } from '@ballot/api-client';
import { Form } from 'react-router';
import { initials } from '../../lib/format';
import { Icons } from '../ui/icons';

export function UserMenu({ user }: { user: Schemas['User'] }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-graphite-800 text-[11px] font-semibold text-graphite-300">
        {initials(user.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-white">{user.name}</span>
        <span className="block truncate text-[11px] text-graphite-400">{user.email}</span>
      </span>
      <Form method="post" action="/sign-out">
        <button
          type="submit"
          title="Sign out"
          className="grid size-8 place-items-center rounded-lg text-graphite-400 hover:bg-graphite-800 hover:text-white"
        >
          <Icons.signOut />
          <span className="sr-only">Sign out</span>
        </button>
      </Form>
    </div>
  );
}
