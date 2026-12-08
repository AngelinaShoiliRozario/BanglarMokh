import { Fragment, useMemo } from 'react';
import { Link } from 'react-router';
import { paths } from '@/lib/paths';
import { splitMentions } from '@/lib/mentions';

interface MentionTextProps {
  text: string;
  mentions: readonly { userId: string; start: number; length: number }[];
  meId: string;
  className?: string;
}

/**
 * The text of a comment. A mention is a link to the person's profile, drawn in green and bold; everything else is plain text.
 * The text goes in as text (never as HTML), so a comment can never add markup or a script to the page.
 * `relative z-10` keeps the link tappable where the invisible tap area of "Helpful" or "Reply" below it reaches up into the bubble.
 */
export function MentionText({ text, mentions, meId, className }: MentionTextProps) {
  const parts = useMemo(() => splitMentions(text, mentions), [text, mentions]);
  return (
    <p className={className}>
      {parts.map((part, i) =>
        part.userId ? (
          <Link key={i} to={paths.profile(part.userId, meId)} className="relative z-10 font-semibold text-brand">
            {part.text}
          </Link>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </p>
  );
}
