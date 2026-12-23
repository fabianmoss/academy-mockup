import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

const PASSWORD = 'academyproject';
const STORAGE_KEY = 'atlas-unlocked';

function readUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeUnlocked() {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // sessionStorage can be unavailable in private browsing contexts
  }
}

export default function PasswordGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(readUnlocked);
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value === PASSWORD) {
      writeUnlocked();
      setUnlocked(true);
      setError(false);
    } else {
      setError(true);
      setValue('');
    }
  };

  if (unlocked) return <>{children}</>;

  return (
    <main className="gate-shell">
      <section className="gate-card" aria-labelledby="gate-title">
        <div className="gate-rule">
          <span>German Music Cultures</span>
          <span>Research repository</span>
        </div>
        <p className="gate-kicker">Restricted edition</p>
        <h1 id="gate-title">Enter the repository</h1>
        <p className="gate-copy">
          This interactive repository and compendium of diverse heritages and creativities in a
          post-migration society is shared with a passphrase. Enter it below to open the plates,
          analyses and audio player.
        </p>
        <form className="gate-form" onSubmit={submit}>
          <label htmlFor="gate-password">Passphrase</label>
          <div className="gate-field">
            <input
              id="gate-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(false);
              }}
              aria-invalid={error}
              aria-describedby={error ? 'gate-error' : undefined}
            />
            <button type="submit">Enter</button>
          </div>
          {error && (
            <p id="gate-error" className="gate-error" role="alert">
              That passphrase is not correct. Please try again.
            </p>
          )}
        </form>
        <p className="gate-foot">
          Analyses are exploratory readings of field recordings, not authoritative
          transcriptions. Recordings remain the property of their rights holders.
        </p>
      </section>
    </main>
  );
}
