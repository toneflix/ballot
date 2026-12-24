import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { ElectionLink } from '../../lib/election-link';
import { Button } from '../ui/button';

/** Opens the election a visitor has a link for. */
export function ElectionFinder() {
  const navigate = useNavigate();
  const [invalid, setInvalid] = useState(false);

  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const path = ElectionLink.toPath(String(new FormData(event.currentTarget).get('link') ?? ''));
    setInvalid(path === null);

    if (path) {
      navigate(path);
    }
  };

  return (
    <form onSubmit={open} className="max-w-lg">
      <label htmlFor="election-link" className="text-[13px] font-medium text-white">
        Have a link from your organizers?
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          id="election-link"
          name="link"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste your voting or results link"
          aria-invalid={invalid}
          aria-describedby={invalid ? 'election-link-error' : undefined}
          onChange={() => setInvalid(false)}
          className="h-12 min-w-0 rounded-xl bg-graphite-800 px-4 text-[15px] text-white outline-none placeholder:text-graphite-400 focus:ring-2 focus:ring-accent sm:flex-1"
        />
        <Button type="submit" className="h-12 px-5">
          Open election
        </Button>
      </div>
      {invalid && (
        <p id="election-link-error" role="alert" className="mt-2 text-[13px] text-[#f5b544]">
          That is not an election link. Copy the whole link from your organizers' message and paste it here.
        </p>
      )}
    </form>
  );
}
