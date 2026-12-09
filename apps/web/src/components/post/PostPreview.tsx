import type { Me, Post, TagInfo } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PostCard, type PreviewMedia } from './PostCard';

interface PreviewInput {
  me: Pick<Me, 'id' | 'name' | 'avatarUrl' | 'city'>;
  kind: 'post' | 'help';
  text: string;
  /** Every tag the post will have: the Tags box and the tags written in the text. */
  tags: readonly TagInfo[];
  audience: 'public' | 'friends' | 'group';
  group: { id: string; name: string } | null;
}

/** Two equal buttons. A long label (for example in Portuguese) wraps inside its button instead of pushing the pair off a 360 px screen. */
const FOOT_BUTTON = 'min-w-0 flex-1 whitespace-normal px-3 text-[15px] leading-5';

/** A post that exists only on this screen: the same shape the server sends, with no likes, no comments and no id of a real post. */
export function buildPreviewPost({ me, kind, text, tags, audience, group }: PreviewInput): Post {
  return {
    id: 'preview',
    kind,
    text,
    topic: null,
    tags: [...tags],
    audience,
    group: audience === 'group' ? group : null,
    city: me.city,
    author: { id: me.id, name: me.name, avatarUrl: me.avatarUrl, city: me.city },
    media: [],
    likeCount: 0,
    replyCount: 0,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
  };
}

interface PostPreviewProps {
  open: boolean;
  onClose: () => void;
  /** "Post now". */
  onPost: () => void;
  canPost: boolean;
  posting: boolean;
  post: Post;
  media: PreviewMedia;
}

/**
 * "This is how your post will look." It shows the real post card (the same one the feed uses) with the pictures and words of the
 * create-post screen. The card is `inert`: nothing in it can be tapped, focused or sent, so a preview can never change anything.
 */
export function PostPreview({ open, onClose, onPost, canPost, posting, post, media }: PostPreviewProps) {
  const { t } = useTranslation();
  const empty = post.text.trim() === '' && media.pictures.length === 0 && !media.video;
  return (
    <Sheet open={open} onClose={onClose} title={t('post.create.previewTitle')}>
      <h3 className="m-0 mb-1 pr-12 text-[18px] font-bold text-ink" aria-hidden="true">
        {t('post.create.previewTitle')}
      </h3>
      <p className="m-0 mb-3 pr-12 text-[14px] leading-5 text-muted">{t('post.create.previewHint')}</p>
      <div className="-mx-5 bg-page py-2">
        {empty ? (
          <p className="m-0 bg-white px-6 py-10 text-center text-[15px] text-muted">{t('post.create.previewEmpty')}</p>
        ) : (
          <div inert>
            <PostCard post={post} preview={media} />
          </div>
        )}
      </div>
      <div className="mt-4 flex gap-2.5">
        <Button variant="soft" size="lg" className={FOOT_BUTTON} onClick={onClose}>
          {t('post.create.previewEdit')}
        </Button>
        <Button size="lg" className={FOOT_BUTTON} disabled={!canPost} loading={posting} onClick={onPost}>
          {t('post.create.previewPost')}
        </Button>
      </div>
    </Sheet>
  );
}
