/** Reads what a voter pastes: a voting, nomination or results link, or an election's id or slug on its own. */
export class ElectionLink {
  private static readonly PATH = /^\/(vote|results)\/[\w-]+(\/|$)/;
  private static readonly NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/i;

  /** The page to open in this app, or null when the text is neither. */
  static toPath(input: string): string | null {
    const text = input.trim();
    if (ElectionLink.NAME.test(text)) {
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
