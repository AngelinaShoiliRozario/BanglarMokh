import { PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostCard } from '@/components/post/PostCard';
import { MarkAvatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { useGroup, useGroupPosts, useToggleGroup } from '@/lib/api/hooks/groups';
import { flatPosts } from '@/lib/api/hooks/posts';
import { errorText } from '@/lib/error-text';
import { groupMeta, groupName, groupTone } from '@/lib/groups';
import { paths } from '@/lib/paths';

/** One community group: a short header and the posts written in it. Only members can read the posts. */
export function GroupPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const group = useGroup(id);
  const toggle = useToggleGroup();
  const joined = group.data?.joined ?? false;
  const posts = useGroupPosts(joined ? id : undefined);

  if (group.isPending) {
    return (
      <Screen className="bg-page">
        <TopBar title={t('groups.title')} fallback={paths.groups} />
        <Loading />
      </Screen>
    );
  }
  if (group.isError) {
    return (
      <Screen className="bg-page">
        <TopBar title={t('groups.title')} fallback={paths.groups} />
        <ErrorState error={group.error} onRetry={() => void group.refetch()} />
      </Screen>
    );
  }

  const g = group.data;
  const list = flatPosts(posts.data);

  return (
    <Screen className="bg-page">
      <TopBar title={groupName(t, g)} fallback={paths.groups} />
      <main className="min-h-0 flex-1 overflow-y-auto pb-6">
        <section className="flex items-center gap-3.5 bg-white px-3.5 py-4">
          <MarkAvatar mark={g.mark} tone={groupTone(g)} size={62} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-muted-2">{groupMeta(t, g)}</div>
            <div className="mt-0.5 text-xs font-semibold text-muted">{t('common.count.members', { count: g.memberCount })}</div>
          </div>
          <Button
            variant={g.joined ? 'outline' : 'primary'}
            size="sm"
            className="rounded-full"
            aria-pressed={g.joined}
            loading={toggle.isPending}
            onClick={() => toggle.mutate({ id: g.id, joined: g.joined }, { onError: (e) => toast.error(errorText(e)) })}
          >
            {g.joined ? t('groups.joined') : t('groups.join')}
          </Button>
        </section>

        {!g.joined && <EmptyState body={t('groups.page.notMember')} />}

        {g.joined && (
          <>
            <div className="px-3.5 py-3">
              <ButtonLink to={paths.newPost({ group: g.id })} variant="outline" size="lg" full icon={<PenLine size={18} aria-hidden="true" />}>
                {t('groups.page.writeHere')}
              </ButtonLink>
            </div>
            <div className="flex flex-col gap-3">
              {posts.isPending && <Loading />}
              {posts.isError && <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />}
              {posts.isSuccess && list.length === 0 && <EmptyState body={t('groups.page.empty')} />}
              {list.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
              {posts.hasNextPage && (
                <div className="flex justify-center">
                  <Button variant="outline" loading={posts.isFetchingNextPage} onClick={() => void posts.fetchNextPage()}>
                    {t('groups.page.showMore')}
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </Screen>
  );
}
