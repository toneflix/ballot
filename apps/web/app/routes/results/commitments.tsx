import type { ApiClient } from "@ballot/api-client";
import {
  type ClientLoaderFunctionArgs,
  useLoaderData,
  useOutletContext,
  useSearchParams,
} from "react-router";
import { Badge } from "../../components/ui/badge";
import { Card } from "../../components/ui/card";
import { api, expectData } from "../../lib/api";
import { dateTime, shortHash } from "../../lib/format";
import type { ResultsContext } from "./layout";

const PAGE_SIZE = 50;

/** Shared by the browser loader and, in SSR builds, the server loader. */
export function load(client: ApiClient, electionId: string, request: Request) {
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;

  return client
    .GET("/public/elections/{election}/commitments", {
      params: {
        path: { election: electionId },
        query: { limit: PAGE_SIZE, cursor },
      },
    })
    .then((result) => expectData(result));
}

/** Typed by hand: SSR builds route through the .ssr.tsx wrapper, so no generated route types exist for this file there. */
export const clientLoader = ({ params, request }: ClientLoaderFunctionArgs) =>
  load(api, params.election ?? "", request);

export default function Commitments() {
  const loaderData = useLoaderData<typeof clientLoader>();
  const { overview } = useOutletContext<ResultsContext>();
  const [, setSearch] = useSearchParams();

  return (
    <Card className="overflow-hidden">
      <header className="px-5 pt-5 pb-3">
        <h2 className="text-sm font-semibold">Signed commitments</h2>
        <p className="mt-1 text-[13px] text-muted">
          Each is signed with this election's key{" "}
          <span className="font-mono text-[12px]" title={overview.public_key}>
            {shortHash(overview.public_key)}
          </span>
          . Only the final one names the ballot and receipt roots, so earlier
          ones cannot date a ballot.
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-140 text-left text-[13px]">
          <thead className="text-[11px] text-muted">
            <tr>
              <th className="px-5 py-2.5 font-medium">#</th>
              <th className="px-5 py-2.5 font-medium">Signed</th>
              <th className="px-5 py-2.5 font-medium">Ballots</th>
              <th className="px-5 py-2.5 font-medium">Ballot root</th>
              <th className="px-5 py-2.5 font-medium">Signature</th>
            </tr>
          </thead>
          <tbody>
            {loaderData.items.map(({ commitment, signature }) => (
              <tr key={commitment.sequence} className="border-t border-canvas">
                <td className="px-5 py-3 font-medium">
                  #{commitment.sequence}{" "}
                  {commitment.is_final && <Badge tone="accent">Final</Badge>}
                </td>
                <td className="px-5 py-3 text-muted">
                  {dateTime(commitment.published_at)}
                </td>
                <td className="px-5 py-3">
                  {commitment.ballot_count.toLocaleString()}
                </td>
                <td className="px-5 py-3 font-mono text-[12px] text-muted">
                  {commitment.ballot_root
                    ? shortHash(commitment.ballot_root)
                    : "—"}
                </td>
                <td
                  className="px-5 py-3 font-mono text-[12px] text-muted"
                  title={signature}
                >
                  {shortHash(signature)}
                </td>
              </tr>
            ))}
            {loaderData.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-muted">
                  No commitments yet. The first is signed within five minutes of
                  the first ballot.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {loaderData.next_cursor && (
        <div className="border-t border-canvas px-5 py-3">
          <button
            type="button"
            onClick={() => setSearch({ cursor: loaderData.next_cursor ?? "" })}
            className="text-[13px] font-medium text-accent-strong hover:underline"
          >
            Later commitments →
          </button>
        </div>
      )}
    </Card>
  );
}
