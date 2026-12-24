import { Link } from 'react-router';
import { ElectionFinder } from '../components/landing/election-finder';
import { ExampleResults } from '../components/landing/example-results';
import { SplitRecords } from '../components/landing/split-records';
import { buttonClass } from '../components/ui/button';
import { Logo } from '../components/ui/logo';
import type { Route } from './+types/landing';

export const meta: Route.MetaFunction = () => [
  { title: 'Toneflix Ballot · Elections anyone can check' },
  {
    name: 'description',
    content:
      'Run elections where only approved voters take part, ballots are stored without names, and anyone can recount the result.',
  },
];

const VOTING_STEPS = [
  {
    title: "Confirm it's you",
    text: 'Enter the email or phone number your organizers have for you, then the one-time code we send. Some elections also let an umpire check your ID.',
  },
  {
    title: 'Cast your ballot',
    text: 'Pick a candidate for each office, check your choices and submit. You vote once, and the ballot goes in without your name.',
  },
  {
    title: 'Keep your receipt',
    text: 'You get a short code. After voting closes, enter it on the results page to confirm that your ballot was counted.',
  },
];

const VISIBILITY = [
  { record: 'Turnout', everyone: 'Yes', umpires: 'Yes' },
  {
    record: 'Totals for each candidate',
    everyone: 'Live or at close, as the organizers choose',
    umpires: 'Live',
  },
  { record: 'Who has voted', everyone: 'No', umpires: 'Yes, with the day' },
  { record: 'Every ballot, without names', everyone: 'After voting closes', umpires: 'After voting closes' },
  { record: 'Who a person voted for', everyone: 'No', umpires: 'No' },
];

const ORGANIZER_TOOLS = [
  {
    title: 'Voter list',
    text: 'Import members from CSV, Excel or a contacts file, and fix duplicates before they are saved.',
  },
  { title: 'Nominations', text: 'Collect nominations with seconders. Nominees accept before they reach the ballot.' },
  {
    title: 'Separate roles',
    text: 'Managers set up the election, umpires oversee it, and the audit log records what they do.',
  },
  { title: 'Your identity', text: 'Add your logo and colors to the results pages your members see.' },
];

const CONTAINER = 'mx-auto max-w-6xl px-5 md:px-8';
const HEADING = 'text-3xl font-semibold tracking-tight text-balance md:text-4xl';

function Header() {
  return (
    <header className={`${CONTAINER} flex h-20 items-center justify-between gap-4`}>
      <Logo />
      <Link to="/workspaces" className={`${buttonClass('ghost')} -mr-4`}>
        Organizer sign in
      </Link>
    </header>
  );
}

function Hero() {
  return (
    <div className={`${CONTAINER} grid items-center gap-14 pt-10 pb-20 lg:grid-cols-[1.1fr_1fr] lg:pt-16 lg:pb-28`}>
      <div>
        <h1 className="text-[40px] leading-[1.05] font-semibold tracking-tight text-balance md:text-6xl">
          Everyone can check the count. No one can see your vote.
        </h1>
        <p className="mt-6 mb-9 max-w-lg text-[17px] leading-relaxed text-graphite-300">
          Toneflix Ballot runs elections for associations, alumni groups and other organizations. Only approved voters
          take part, and anyone can recount the result.
        </p>
        <ElectionFinder />
      </div>
      <SplitRecords />
    </div>
  );
}

function VotingSteps() {
  return (
    <section className={`${CONTAINER} py-20 md:py-28`}>
      <h2 className={HEADING}>Voting takes three steps</h2>
      <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
        {VOTING_STEPS.map((step, index) => (
          <li key={step.title}>
            <span className="grid size-9 place-items-center rounded-full bg-accent-tint text-sm font-semibold text-accent-strong">
              {index + 1}
            </span>
            <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
            <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Visibility() {
  return (
    <section className="bg-white py-20 md:py-28">
      <div className={CONTAINER}>
        <h2 className={HEADING}>Who can see what</h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
          Umpires oversee the election, so they can tell who has voted. How someone voted is never recorded against
          their name.
        </p>
        <table className="mt-10 w-full table-fixed text-left text-[13px] sm:text-[15px]">
          <thead className="text-[13px] text-muted">
            <tr>
              <th className="py-3 pr-4 pl-3 font-medium">Record</th>
              <th className="py-3 pr-4 font-medium">Everyone</th>
              <th className="py-3 font-medium">Umpires</th>
            </tr>
          </thead>
          <tbody>
            {VISIBILITY.map((row) => (
              <tr key={row.record} className="border-t border-canvas align-top last:bg-accent-tint">
                <th scope="row" className="py-4 pr-4 pl-3 font-semibold">
                  {row.record}
                </th>
                <td className="py-4 pr-4">{row.everyone}</td>
                <td className="py-4 pr-3">{row.umpires}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Recount() {
  return (
    <section className={`${CONTAINER} grid items-center gap-12 py-20 md:py-28 lg:grid-cols-[1fr_1.3fr]`}>
      <div>
        <h2 className={HEADING}>Recount it yourself</h2>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          While ballots arrive, the count is signed every five minutes. When voting closes, every ballot is published
          without names, and your browser can recount them all and check the final signature.
        </p>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          The result becomes official once two umpires have signed the same count.
        </p>
      </div>
      <ExampleResults />
    </section>
  );
}

function Organizers() {
  return (
    <section className="bg-graphite-950 text-white">
      <div className={`${CONTAINER} grid gap-12 py-20 md:py-28 lg:grid-cols-[1fr_1.6fr]`}>
        <div>
          <h2 className={HEADING}>For organizers</h2>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-graphite-300">
            Each organization gets its own workspace for members, elections and results.
          </p>
          <Link to="/workspaces" className={`${buttonClass()} mt-7 h-12 px-5`}>
            Sign in to your workspace
          </Link>
        </div>
        <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {ORGANIZER_TOOLS.map((tool) => (
            <div key={tool.title}>
              <dt className="text-lg font-semibold">{tool.title}</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-graphite-300">{tool.text}</dd>
            </div>
          ))}
        </dl>
      </div>
      <footer className={CONTAINER}>
        <div className="border-t border-graphite-800 py-8">
          <Logo />
        </div>
      </footer>
    </section>
  );
}

export default function Landing() {
  return (
    <main>
      <div className="bg-graphite-950 text-white">
        <Header />
        <Hero />
      </div>
      <VotingSteps />
      <Visibility />
      <Recount />
      <Organizers />
    </main>
  );
}
