/** Remembers the management page a signed-out user asked for, so the emailed link can open it. */
class SignInReturn {
  private static readonly KEY = 'ballot.sign-in.next';
  private static readonly HOME = '/workspaces';

  /** The sign-in page, set to come back to `next`. */
  signInPath(next: string | null): string {
    const path = this.managementPath(next);

    return path ? `/sign-in?next=${encodeURIComponent(path)}` : '/sign-in';
  }

  /** The page open in this browser tab. */
  currentPage(): string {
    return window.location.pathname + window.location.search;
  }

  /** Kept in localStorage because the emailed link usually opens in a new tab. */
  remember(next: string | null): void {
    const path = this.managementPath(next);

    if (path) {
      localStorage.setItem(SignInReturn.KEY, path);
    } else {
      this.forget();
    }
  }

  saved(): string | null {
    return this.managementPath(localStorage.getItem(SignInReturn.KEY));
  }

  forget(): void {
    localStorage.removeItem(SignInReturn.KEY);
  }

  /** Where to go once signed in. Each saved page is used once. */
  take(): string {
    const path = this.saved();
    this.forget();

    return path ?? SignInReturn.HOME;
  }

  /** Accepts only paths inside the management area of this app. */
  private managementPath(next: string | null): string | null {
    if (!next || !URL.canParse(next, window.location.origin)) {
      return null;
    }

    const { origin, pathname, search } = new URL(next, window.location.origin);

    return origin === window.location.origin && /^\/(w\/|workspaces\/|system(\/|$))/.test(pathname)
      ? pathname + search
      : null;
  }
}

export const signInReturn = new SignInReturn();
