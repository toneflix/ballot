import type { Schemas } from '@ballot/api-client';
import { Form } from 'react-router';
import { accessLabel } from '../../lib/access';
import { Avatar } from './avatar';
import { Badge } from './badge';
import { PlainButton } from './button';
import { Card } from './card';

/** People and the access they hold, each with a remove button when allowed. */
export function RoleList({
  assignments,
  canRemove,
  showScope = false,
}: {
  assignments: Schemas['RoleAssignment'][];
  canRemove: (assignment: Schemas['RoleAssignment']) => boolean;
  showScope?: boolean;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[13px]">
          <thead className="text-[11px] text-muted">
            <tr>
              <th className="px-5 py-3 font-medium">Person</th>
              <th className="px-5 py-3 font-medium">Access</th>
              {showScope && <th className="px-5 py-3 font-medium">Held on</th>}
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {assignments.map((assignment) => (
              <tr key={assignment.id} className="border-t border-canvas">
                <td className="px-5 py-3">
                  <span className="flex items-center gap-3">
                    <Avatar name={assignment.user.name} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{assignment.user.name}</span>
                      <span className="block truncate text-[11px] text-muted">{assignment.user.email}</span>
                    </span>
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {accessLabel(assignment)}
                    {assignment.permission && <Badge>Permission</Badge>}
                    {assignment.custom_role && <Badge>Custom</Badge>}
                  </span>
                </td>
                {showScope && (
                  <td className="px-5 py-3 text-muted">
                    {assignment.scope_type === 'workspace' ? 'Whole workspace' : assignment.scope_name}
                  </td>
                )}
                <td className="px-5 py-3 text-right">
                  {canRemove(assignment) && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="revoke" />
                      <input type="hidden" name="id" value={assignment.id} />
                      <PlainButton type="submit" className="text-[12px] font-medium text-muted hover:text-danger-fg">
                        Remove
                      </PlainButton>
                    </Form>
                  )}
                </td>
              </tr>
            ))}
            {assignments.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-6 text-muted">
                  Nobody has a role here yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
