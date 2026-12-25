import { Link } from 'react-router';
import { BallotPicture } from '../components/landing/ballot-picture';
import { ElectionFinder } from '../components/landing/election-finder';
import { ExampleResults } from '../components/landing/example-results';
import { buttonClass } from '../components/ui/button';
import { Logo } from '../components/ui/logo';
import type { Route } from './+types/landing';

export const meta: Route.MetaFunction = () => [
  { title: "Toneflix Ballot · Elections that don't end in an argument" },
  {
    name: 'description',
    content:
      'Online voting for alumni groups, associations and clubs. Your vote stays secret, and everyone can trust the result.',
  },
];

const WORRIES = [
  {
    question: 'Who counted the votes?',
    answer: 'Check it yourself. When voting ends, anyone can count the ballots again. There are no names on them.',
  },
  {
    question: 'Will they know who I voted for?',
    answer:
      'No. We never keep your name with your vote, so nobody can look it up. That includes the people running the election.',
  },
  {
    question: 'What stops someone voting twice?',
    answer: 'Only members on the list can vote, and each of them gets one ballot.',
  },
  {
    question: "What if I can't be there?",
    answer:
      "Vote from your phone, wherever you are. We'll send you a code, so there's no app or password to deal with.",
  },
];

const CONTAINER = 'mx-auto max-w-6xl px-5 md:px-8';
const HEADING = 'text-3xl font-semibold tracking-tight text-balance md:text-[44px] md:leading-[1.1]';

function Header() {
  return (
    <header className={`${CONTAINER} flex h-20 items-center justify-between gap-4`}>
      <Logo />
      <Link to="/workspaces" className={`${buttonClass('ghost')} -mr-4`}>
        Sign in
      </Link>
    </header>
  );
}

function Hero() {
  return (
    <div className={`${CONTAINER} grid items-center gap-14 pt-8 pb-20 lg:grid-cols-[1.15fr_1fr] lg:pt-14 lg:pb-28`}>
      <div>
        <h1 className="text-[42px] leading-[1.05] font-semibold tracking-tight text-balance md:text-[64px]">
          Elections that don't end in an argument.
        </h1>
        <p className="mt-6 mb-10 max-w-lg text-lg leading-relaxed text-graphite-300">
          Toneflix Ballot is online voting for alumni groups, associations and clubs. Your vote stays secret, and
          everyone can trust the result.
        </p>
        <ElectionFinder />
      </div>
      <BallotPicture />
    </div>
  );
}

function Worries() {
  return (
    <section className={`${CONTAINER} py-20 md:py-28`}>
      <h2 className={HEADING}>The questions every election gets</h2>
      <dl className="mt-12 grid gap-x-16 gap-y-12 md:grid-cols-2">
        {WORRIES.map((worry) => (
          <div key={worry.question}>
            <dt className="text-xl font-semibold tracking-tight md:text-2xl">“{worry.question}”</dt>
            <dd className="mt-3 max-w-md text-[17px] leading-relaxed text-muted">{worry.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Results() {
  return (
    <section className="bg-white">
      <div className={`${CONTAINER} grid items-center gap-12 py-20 md:py-28 lg:grid-cols-[1fr_1.3fr]`}>
        <div>
          <h2 className={HEADING}>One result, and everyone sees it</h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted">
            No waiting for someone to announce the winner. It's all on one page, and two umpires sign off before it's
            official.
          </p>
        </div>
        <ExampleResults />
      </div>
    </section>
  );
}

function Organizers() {
  return (
    <section className="bg-graphite-950 text-white">
      <div className={`${CONTAINER} py-20 md:py-28`}>
        <h2 className={HEADING}>Running the election?</h2>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-graphite-300">
          Bring your member list, add the candidates and pick your dates. We'll take care of the codes, the counting and
          the results.
        </p>
        <Link to="/workspaces" className={`${buttonClass()} mt-8 h-12 px-5`}>
          Sign in to set it up
        </Link>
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
      <Worries />
      <Results />
      <Organizers />
    </main>
  );
}
