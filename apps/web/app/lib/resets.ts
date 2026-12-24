import { api, expectData } from './api';

/** True when resets are turned on and the user may run them. */
export async function canReset(): Promise<boolean> {
  const { enabled, allowed } = await api.GET('/system/resets').then(expectData);

  return enabled && allowed;
}
