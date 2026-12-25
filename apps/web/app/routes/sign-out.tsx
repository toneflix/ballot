import { redirect } from 'react-router';
import { api } from '../lib/api';
import { signInReturn } from '../lib/sign-in-return';
import { workspaceViews } from '../lib/workspace';

export async function clientAction() {
  await api.DELETE('/auth/sessions/current');
  workspaceViews.clear();
  signInReturn.forget();

  throw redirect('/');
}

export async function clientLoader() {
  throw redirect('/');
}
