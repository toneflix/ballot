import type { LoaderFunctionArgs } from 'react-router';
import { serverApi } from '../../lib/server-api';
import { load } from './layout';

export { clientLoader, default, meta } from './layout';

/** Used instead of ./layout.tsx in SSR builds, so this public page renders with its data on the server. */
export const loader = ({ params, request }: LoaderFunctionArgs) => load(serverApi(request), params.election ?? '');
