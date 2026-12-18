import { useState } from 'react';

/** A one-time-code field drawn as separate digit boxes over a single real input. */
export function CodeInput({ length, name, autoFocus = true }: { length: number; name: string; autoFocus?: boolean }) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);

  return (
    <div className="relative">
      <div className="flex justify-between gap-2" aria-hidden="true">
        {Array.from({ length }, (_, index) => {
          const active = focused && (index === value.length || (index === length - 1 && value.length === length));

          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are fixed positions
              key={index}
              className={`grid h-14 flex-1 place-items-center rounded-xl bg-white text-2xl font-semibold shadow-card ${
                active ? 'ring-2 ring-accent' : ''
              }`}
            >
              {value[index] ?? ''}
            </span>
          );
        })}
      </div>
      <input
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`\\d{${length}}`}
        required
        // biome-ignore lint/a11y/noAutofocus: the code is the only thing on this step
        autoFocus={autoFocus}
        aria-label={`${length}-digit code`}
        className="absolute inset-0 size-full cursor-text opacity-0"
      />
    </div>
  );
}
