import { useMutation } from '@tanstack/react-query';
import { Lock, LogOut, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { meApi } from '@/lib/api/endpoints';
import { useBlocks, useToggleBlock, useUpdateMe } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { currentLang, LANGS, LANG_NAMES, setLang } from '@/i18n';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/** Language, blocked people, log out and delete account. */
export function Settings() {
  const { t } = useTranslation();
  const lang = currentLang();
  const updateMe = useUpdateMe();
  const blocks = useBlocks();
  const unblock = useToggleBlock();
  const signOut = useSession((s) => s.signOut);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const remove = useMutation({
    mutationFn: () => meApi.remove(),
    onSuccess: () => {
      // The server already ended every login of this account, so the screen only has to forget it.
      useSession.getState().expire();
      toast.show(t('profile.settingsPage.deleted'));
    },
    onError: (e) => {
      setConfirmDelete(false);
      toast.error(errorText(e));
    },
  });

  const pickLang = (id: (typeof LANGS)[number]) => {
    if (id === lang) return;
    setLang(id);
    // Saved on the account too, so the same language opens on the next device. A failure here is not important.
    updateMe.mutate({ uiLang: id });
  };

  const logout = async () => {
    setLeaving(true);
    await signOut();
  };

  return (
    <Screen className="bg-page">
      <TopBar title={t('profile.settingsPage.title')} fallback="/profile" />
      <main className="min-h-0 flex-1 overflow-y-auto pb-8">
        <Section title={t('profile.settingsPage.language')} id="settings-lang">
          <div role="group" aria-labelledby="settings-lang" className="flex gap-2">
            {LANGS.map((id) => {
              const on = id === lang;
              return (
                <button
                  key={id}
                  type="button"
                  lang={id}
                  aria-pressed={on}
                  onClick={() => pickLang(id)}
                  className={cn('h-[46px] flex-1 rounded-[14px] border-[1.5px] text-[15px] font-bold', on ? 'border-brand bg-brand-tint text-brand' : 'border-line-2 bg-white text-ink')}
                >
                  {LANG_NAMES[id]}
                </button>
              );
            })}
          </div>
          <p className="m-0 mt-2.5 text-[13px] leading-[18px] text-muted">{t('profile.settingsPage.languageNote')}</p>
        </Section>

        <Section title={t('profile.settingsPage.privacy')} id="settings-privacy">
          <p className="m-0 flex items-start gap-2.5 text-[14px] leading-5 text-ink-2">
            <Lock size={18} className="mt-0.5 flex-none text-brand" aria-hidden="true" />
            {t('profile.settingsPage.phoneNote')}
          </p>
        </Section>

        <Section title={t('profile.settingsPage.blocked')} id="settings-blocked">
          {blocks.isPending && <Loading className="py-6" />}
          {blocks.isError && <ErrorState error={blocks.error} onRetry={() => void blocks.refetch()} />}
          {blocks.isSuccess && blocks.data.items.length === 0 && <EmptyState className="py-6" body={t('profile.settingsPage.blockedNone')} />}
          {blocks.isSuccess && blocks.data.items.length > 0 && (
            <ul className="m-0 list-none p-0">
              {blocks.data.items.map((u) => (
                <li key={u.id} className="flex min-h-[60px] items-center gap-3">
                  <Link to={paths.profile(u.id)} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar user={u} size={44} />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{u.name}</span>
                  </Link>
                  <Button
                    variant="soft"
                    size="sm"
                    aria-label={t('profile.settingsPage.unblockLabel', { name: u.name })}
                    disabled={unblock.isPending}
                    onClick={() =>
                      unblock.mutate(
                        { userId: u.id, blocked: true },
                        { onSuccess: () => toast.show(t('profile.blocked.unblocked', { name: u.name })), onError: (e) => toast.error(errorText(e)) },
                      )
                    }
                  >
                    {t('profile.settingsPage.unblock')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t('profile.settingsPage.account')} id="settings-account">
          <div className="flex flex-col gap-2.5">
            <Button variant="soft" size="lg" full loading={leaving} icon={<LogOut size={18} aria-hidden="true" />} onClick={() => void logout()}>
              {t('profile.settingsPage.logout')}
            </Button>
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[16px] font-bold text-danger active:bg-page">
              <Trash2 size={18} aria-hidden="true" />
              {t('profile.settingsPage.delete')}
            </button>
          </div>
        </Section>
      </main>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('profile.settingsPage.deleteTitle')}
        body={t('profile.settingsPage.deleteBody')}
        confirm={t('profile.settingsPage.deleteYes')}
        danger
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Screen>
  );
}

function Section({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-2 bg-white px-4 py-4">
      <h2 id={id} className="m-0 mb-3 text-[16px] font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  );
}
