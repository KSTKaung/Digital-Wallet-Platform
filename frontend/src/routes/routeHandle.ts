/** What a route declares in `handle`: the page title (document title and route focus). */
export interface RouteHandle {
  title: string;
}

export function titleHandle(title: string): RouteHandle {
  return { title };
}

/** The title of the deepest matched route that declares one. */
export function routeTitle(matches: readonly { handle: unknown }[]): string | null {
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const handle = matches[i]?.handle;
    if (
      typeof handle === 'object' &&
      handle !== null &&
      'title' in handle &&
      typeof handle.title === 'string'
    ) {
      return handle.title;
    }
  }
  return null;
}
