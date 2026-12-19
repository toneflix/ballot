const ACTION_LABELS: Record<string, string> = {
  'auth.link_requested': 'Sign-in link requested',
  'auth.session_started': 'Signed in',
  'auth.session_ended': 'Signed out',
};

/** Readable label for an audit action, falling back to the action name in sentence case. */
export function actionLabel(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) {
    return known;
  }

  const words = action.replace(/[._]/g, ' ').trim();

  return words.charAt(0).toUpperCase() + words.slice(1);
}
