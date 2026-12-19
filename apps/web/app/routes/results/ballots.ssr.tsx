import type { LoaderFunctionArgs } from 'react-router';
import { serverApi } from '../../lib/server-api';
import { load } from './ballots';

export { clientLoader, default } from './ballots';

/** Used instead of ./ballots.tsx in SSR builds, so this public page renders with its data on the server. */
export const loader = ({ params, request }: LoaderFunctionArgs) =>
  load(serverApi(request), params.election ?? '', request);
