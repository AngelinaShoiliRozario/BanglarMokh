import { useEffect } from 'react';

/**
 * For the pages that open without login (a private CV link, the page behind a QR code).
 * - search engines and web archives are told not to keep the page,
 * - the tab gets a plain title, with no person's name in it (a title is kept in browser history and in tab lists).
 * The browser also never sends this address (it has a secret in it) to another website as the "referrer": the whole app says
 * so once, in index.html (<meta name="referrer" content="no-referrer">).
 * The server sends the same "noindex" in a header too; this is the second lock, for the page itself.
 */
export function useNoIndex(title: string) {
  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow, noarchive';
    document.head.append(robots);
    const before = document.title;
    document.title = title;
    return () => {
      robots.remove();
      document.title = before;
    };
  }, [title]);
}
