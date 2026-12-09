import type { Me, UpdateMeBody } from '@banglarmokh/contracts';
import { cities, districts } from '@banglarmokh/contracts/constants';
import { Camera, ShieldCheck, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { InlineError, Spinner } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { TopBar } from '@/components/ui/TopBar';
import { mediaSrc } from '@/lib/api/http';
import { useUpdateMe } from '@/lib/api/hooks/users';
import { errorText } from '@/lib/error-text';
import { useSession } from '@/lib/session';
import { ACCEPT, checkFile, uploadFile } from '@/lib/upload';
import { EditWork, type WorkDraft } from './EditWork';
import { FIELD, Field } from './formParts';

type City = (typeof cities)[number];
type District = (typeof districts)[number];

const asCity = (v: string | null): City | null => ((cities as readonly string[]).includes(v ?? '') ? (v as City) : null);
const asDistrict = (v: string | null): District | null => ((districts as readonly string[]).includes(v ?? '') ? (v as District) : null);

const BIO_MAX = 300;

/** Change your own details. Only what you really changed is sent to the server. */
export function EditProfile() {
  const me = useSession((s) => s.me);
  if (!me) return null;
  return <EditForm me={me} />;
}

function EditForm({ me }: { me: Me }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const update = useUpdateMe();
  const formId = useId();
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(me.name);
  const [nameBn, setNameBn] = useState(me.nameBn ?? '');
  const [bio, setBio] = useState(me.bio);
  const [city, setCity] = useState<City | null>(asCity(me.city));
  const [district, setDistrict] = useState<District | null>(asDistrict(me.district));
  const [area, setArea] = useState(me.area ?? '');
  const [work, setWork] = useState<WorkDraft>(() => ({
    trade: me.trade ?? '',
    skills: me.skills,
    languages: me.languages,
    openOn: me.openToWork?.on ?? false,
    openFrom: me.openToWork?.from ?? '',
    audience: me.openToWork?.audience ?? 'employers',
    visibility: me.workVisibility,
  }));
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me.avatarUrl);
  const [coverUrl, setCoverUrl] = useState<string | null>(me.coverUrl);
  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const patch: UpdateMeBody = {};
  if (name.trim() !== me.name) patch.name = name.trim();
  if ((nameBn.trim() || null) !== me.nameBn) patch.nameBn = nameBn.trim() || null;
  if (bio.trim() !== me.bio) patch.bio = bio.trim();
  if (city && city !== me.city) patch.city = city;
  if (district !== asDistrict(me.district)) patch.district = district;
  if ((area.trim() || null) !== me.area) patch.area = area.trim() || null;
  if ((work.trade.trim() || null) !== me.trade) patch.trade = work.trade.trim() || null;
  if (JSON.stringify(work.skills) !== JSON.stringify(me.skills)) patch.skills = work.skills;
  if (JSON.stringify(work.languages) !== JSON.stringify(me.languages)) patch.languages = work.languages;
  const open = { on: work.openOn, from: work.openOn && work.openFrom ? work.openFrom : null, audience: work.audience };
  const before = me.openToWork ?? { on: false, from: null, audience: 'employers' as const };
  if (JSON.stringify(open) !== JSON.stringify({ on: before.on, from: before.from, audience: before.audience })) patch.openToWork = open;
  if (work.visibility !== me.workVisibility) patch.workVisibility = work.visibility;
  if (avatarUrl !== me.avatarUrl) patch.avatarUrl = avatarUrl;
  if (coverUrl !== me.coverUrl) patch.coverUrl = coverUrl;

  const dirty = Object.keys(patch).length > 0;
  // A trade is one short line of at least 2 letters (or empty).
  const valid = name.trim().length >= 2 && city !== null && (work.trade.trim() === '' || work.trade.trim().length >= 2);
  const cover = mediaSrc(coverUrl);

  const pick = async (kind: 'avatar' | 'cover', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile('image', file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    setUploading(kind);
    try {
      const url = await uploadFile('image', file, file.name);
      if (kind === 'avatar') setAvatarUrl(url);
      else setCoverUrl(url);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || update.isPending || uploading) return;
    if (!dirty) {
      navigate('/profile', { replace: true });
      return;
    }
    setError(null);
    update.mutate(patch, {
      onSuccess: () => {
        toast.show(t('profile.edit.saved'));
        navigate('/profile', { replace: true });
      },
      onError: (err) => setError(errorText(err)),
    });
  };

  return (
    <Screen className="bg-white">
      <TopBar
        title={t('profile.edit.title')}
        fallback="/profile"
        right={
          <Button type="submit" form={formId} size="sm" className="mr-1 h-10 rounded-full px-5" disabled={!valid || !!uploading} loading={update.isPending}>
            {t('profile.edit.save')}
          </Button>
        }
      />

      <form id={formId} onSubmit={submit} noValidate className="min-h-0 flex-1 overflow-y-auto pb-8">
        <div className="relative">
          <button
            type="button"
            aria-label={t('profile.edit.changeCover')}
            disabled={uploading === 'cover'}
            onClick={() => coverInput.current?.click()}
            className="relative block h-[150px] w-full overflow-hidden bg-gradient-to-br from-brand to-brand-dark"
          >
            {cover && <img src={cover} alt="" className="h-full w-full object-cover" />}
            <span aria-hidden="true" className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-night/55 text-white">
              {uploading === 'cover' ? <Spinner size={18} className="text-white" /> : <Camera size={18} />}
            </span>
          </button>
          {coverUrl && (
            <button
              type="button"
              aria-label={t('profile.edit.removeCover')}
              onClick={() => setCoverUrl(null)}
              className="absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-night/55 text-white"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
          <input ref={coverInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick('cover', e)} />

          <div className="absolute -bottom-10 left-4">
            <button
              type="button"
              aria-label={t('profile.edit.changePhoto')}
              disabled={uploading === 'avatar'}
              onClick={() => avatarInput.current?.click()}
              className="relative block rounded-full"
            >
              <Avatar user={{ id: me.id, name, avatarUrl }} size={84} className="rounded-full ring-4 ring-white" />
              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-white bg-brand text-white">
                {uploading === 'avatar' ? <Spinner size={14} className="text-white" /> : <Camera size={14} strokeWidth={2.4} />}
              </span>
            </button>
            <input ref={avatarInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick('avatar', e)} />
          </div>
        </div>

        <div className="flex flex-col gap-5 px-4 pt-14">
          <Field label={t('profile.edit.name')} htmlFor={`${formId}-name`}>
            <input id={`${formId}-name`} value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} className={FIELD} />
            {name.trim().length > 0 && name.trim().length < 2 && <InlineError>{t('profile.edit.nameTooShort')}</InlineError>}
          </Field>

          <Field label={t('profile.edit.nameBn')} htmlFor={`${formId}-namebn`}>
            <input id={`${formId}-namebn`} lang="bn" value={nameBn} maxLength={60} onChange={(e) => setNameBn(e.target.value)} className={`${FIELD} font-['Hind_Siliguri']`} />
          </Field>

          <Field label={t('profile.edit.bio')} htmlFor={`${formId}-bio`} hint={t('profile.edit.bioHint')}>
            <textarea
              id={`${formId}-bio`}
              value={bio}
              maxLength={BIO_MAX}
              rows={3}
              onChange={(e) => setBio(e.target.value)}
              className="w-full resize-none rounded-xl border border-line-2 bg-white px-3.5 py-3 text-sm leading-6 outline-none focus:border-brand"
            />
            <span className="text-right text-[11px] text-muted-2">{t('profile.edit.bioLeft', { count: BIO_MAX - bio.length })}</span>
          </Field>

          <section aria-labelledby={`${formId}-city`}>
            <div id={`${formId}-city`} className="mb-2.5 text-xs font-bold text-muted">
              {t('profile.edit.city')}
            </div>
            <div className="flex flex-wrap gap-2">
              {cities.map((c) => (
                <Chip key={c} selected={city === c} onSelect={() => setCity(c)}>
                  {t(`common.cities.${c}`)}
                </Chip>
              ))}
            </div>
          </section>

          <section aria-labelledby={`${formId}-district`}>
            <div id={`${formId}-district`} className="mb-2.5 text-xs font-bold text-muted">
              {t('profile.edit.district')}
            </div>
            <div className="flex flex-wrap gap-2">
              {districts.map((d) => (
                <Chip key={d} selected={district === d} onSelect={() => setDistrict(district === d ? null : d)}>
                  {t(`common.districts.${d}`)}
                </Chip>
              ))}
            </div>
          </section>

          <Field label={t('profile.edit.area')} htmlFor={`${formId}-area`} hint={t('profile.edit.areaExample')}>
            <input id={`${formId}-area`} value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} className={FIELD} />
          </Field>

          <EditWork draft={work} onChange={(next) => setWork((w) => ({ ...w, ...next }))} />

          <div className="flex items-center gap-2.5 rounded-2xl bg-brand-tint px-4 py-3 text-xs font-semibold leading-[18px] text-ink-2">
            <ShieldCheck size={20} strokeWidth={2} className="flex-none text-brand" aria-hidden="true" />
            {work.visibility === 'everyone' ? t('work.edit.publicNoteWork') : t('profile.edit.publicNote')}
          </div>

          <InlineError>{error}</InlineError>
        </div>
      </form>
    </Screen>
  );
}
