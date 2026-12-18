import { redirect } from 'react-router';
import { api } from '../lib/api';
import { workspaceViews } from '../lib/workspace';

export async function clientAction() {
  await api.DELETE('/auth/sessions/current');
  workspaceViews.clear();

  throw redirect('/sign-in');
}

export async function clientLoader() {
  throw redirect('/');
}
