import type { ReactNode } from 'react';
import { Form, useNavigation } from 'react-router';
import { Button } from './button';
import { Card } from './card';
import { Field, FormMessage, TextInput } from './form';

/** Asks for `confirmation` to be typed back, for a page action to pass on with the reset. */
export function ResetForm({ confirmation, action, error }: { confirmation: string; action: string; error?: string }) {
  const busy = useNavigation().state !== 'idle';

  return (
    <Form method="post" className="flex flex-col gap-3">
      <input type="hidden" name="intent" value="reset" />
      <Field label={`Type “${confirmation}” to confirm`}>
        <TextInput name="confirmation" required autoComplete="off" />
      </Field>
      <Button type="submit" variant="danger" disabled={busy} className="self-start">
        {action}
      </Button>
      {error && <FormMessage>{error}</FormMessage>}
    </Form>
  );
}

export function ResetCard({
  title,
  children,
  footer,
  className = '',
  ...form
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  confirmation: string;
  action: string;
  error?: string;
}) {
  return (
    <Card className={`p-6 ${className}`}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 mb-4 text-[13px] text-muted">{children}</p>
      <ResetForm {...form} />
      {footer && <div className="mt-4 text-[13px] text-muted">{footer}</div>}
    </Card>
  );
}
