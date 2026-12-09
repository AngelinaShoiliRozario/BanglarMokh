import type { Post } from '@banglarmokh/contracts';
import { splitTags } from '@banglarmokh/contracts/tags';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { hashLabel } from '@/lib/tags';

/** A tag is drawn in the green of the app. Tapping it opens the search page for that tag. */
const TAG_LINK = 'font-semibold text-ptGreen-700 hover:underline';

interface PostTextProps {
  post: Pick<Post, 'id' | 'text' | 'tags'>;
  /** On the post page itself the words are not a link to the post. */
  detail?: boolean;
  /** The post has photos or a video under the words (a little less space under the text). */
  withMedia: boolean;
}

/**
 * The words of a post and its tags. A tag written inside the words (#room) is a green link in place; the tags the writer added in the
 * Tags box (and are not in the words) are a green line under the words. The words are drawn as React text, never as HTML,
 * so nothing a person writes can become markup or a script.
 */
export function PostText({ post, detail = false, withMedia }: PostTextProps) {
  const { t } = useTranslation();
  const segments = post.text.includes('#') ? splitTags(post.text) : [];
  const written = new Set(segments.flatMap((s) => (s.kind === 'tag' ? [s.name] : [])));
  const added = post.tags.filter((tag) => !written.has(tag.name));
  const below = withMedia ? 'pb-3' : 'pb-3.5';
  if (!post.text && added.length === 0) return null;

  const link = (children: string, key: number) => (
    <Link key={key} to={paths.post(post.id)}>
      {children}
    </Link>
  );

  return (
    <>
      {post.text && (
        <p className={cn('m-0 whitespace-pre-wrap break-words px-3 text-[15px] leading-5 text-ink', added.length > 0 ? 'pb-2' : below)}>
          {segments.length === 0
            ? detail
              ? post.text
              : (
                <Link to={paths.post(post.id)} className="block">
                  {post.text}
                </Link>
              )
            : segments.map((s, i) =>
                s.kind === 'tag' ? (
                  <Link key={i} to={paths.tag(s.name)} className={TAG_LINK}>
                    {s.text}
                  </Link>
                ) : detail ? (
                  s.text
                ) : (
                  link(s.text, i)
                ),
              )}
        </p>
      )}
      {added.length > 0 && (
        <ul aria-label={t('post.tagsLabel')} className={cn('m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 px-3 text-[15px] leading-5', below)}>
          {added.map((tag) => (
            <li key={tag.name}>
              <Link to={paths.tag(tag.name)} className={cn(TAG_LINK, 'inline-block py-1')}>
                {hashLabel(tag)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
