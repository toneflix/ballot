/** Reads a form field as trimmed text, or null when empty. */
export function text(form: FormData, name: string): string | null {
  const value = String(form.get(name) ?? '').trim();

  return value === '' ? null : value;
}

/** The API's error message, or a fallback. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  const message = (error as { error?: { message?: unknown } } | undefined)?.error?.message;

  return typeof message === 'string' ? message : fallback;
}

/** A datetime-local value in the browser's zone, as an ISO time, or null. */
export function localTime(form: FormData, name: string): string | null {
  const value = text(form, name);

  return value ? new Date(value).toISOString() : null;
}

/** An ISO time as a datetime-local input value in the browser's zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) {
    return '';
  }

  const date = new Date(iso);

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
