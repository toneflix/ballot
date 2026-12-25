/** Reads what a voter pastes: a voting, nomination or results link, or a bare election id. */
export class ElectionLink {
  private static readonly PATH = /^\/(vote|results)\/[\w-]+(\/|$)/;
  private static readonly ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

  /** The page to open in this app, or null when the text is neither. */
  static toPath(input: string): string | null {
    const text = input.trim();
    if (ElectionLink.ID.test(text)) {
      return `/vote/${text.toLowerCase()}`;
    }

    const link = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    if (!URL.canParse(link)) {
      return null;
    }

    const { pathname, search } = new URL(link);

    return ElectionLink.PATH.test(pathname) ? pathname + search : null;
  }
}
