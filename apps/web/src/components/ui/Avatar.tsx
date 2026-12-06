import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { initials, toneClass, toneClassByNumber } from '@/lib/people';

export interface AvatarUser {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

interface AvatarProps {
  user: AvatarUser;
  size?: number;
  /** Green dot at the bottom right (friend is active now). */
  online?: boolean;
  /** Border colour class, for example "ring-white". Used on stacked avatars. */
  className?: string;
  /** "square" is the rounded square (rounded-2xl) the design uses on group badges and the profile page. */
  shape?: 'round' | 'square';
}

/** A round picture, or the person's initials on a colour that never changes for that person. */
export function Avatar({ user, size = 42, online = false, className, shape = 'round' }: AvatarProps) {
  const src = mediaSrc(user.avatarUrl);
  const corner = shape === 'square' ? 'rounded-2xl' : 'rounded-full';
  return (
    <span className={cn('relative inline-flex flex-none', className)} style={{ width: size, height: size }}>
      {src ? (
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className={cn('h-full w-full bg-avatar-blank object-cover', corner)} />
      ) : (
        <span
          aria-hidden="true"
          className={cn('flex h-full w-full items-center justify-center font-extrabold', corner, toneClass(user.id))}
          style={{ fontSize: Math.max(11, Math.round(size * 0.31)) }}
        >
          {initials(user.name)}
        </span>
      )}
      {online && (
        <span
          aria-hidden="true"
          className={cn('absolute rounded-full border-white bg-online', size >= 52 ? 'border-[3px]' : size >= 36 ? 'border-[2.5px]' : 'border-2')}
          style={{
            width: size >= 52 ? 14 : size >= 36 ? 12 : 10,
            height: size >= 52 ? 14 : size >= 36 ? 12 : 10,
            right: size >= 52 ? 0 : -1,
            bottom: size >= 52 ? 0 : -1,
          }}
        />
      )}
    </span>
  );
}

interface MarkAvatarProps {
  /** Two letters, for example "LX". */
  mark: string;
  tone: number;
  size?: number;
  className?: string;
}

/** Square-ish badge used for community groups (city or topic groups have no photo). */
export function MarkAvatar({ mark, tone, size = 46, className }: MarkAvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex flex-none items-center justify-center rounded-2xl font-extrabold', toneClassByNumber(tone), className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.29) }}
    >
      {mark}
    </span>
  );
}

interface GroupAvatarProps {
  photoUrl?: string | null;
  members: AvatarUser[];
  size?: number;
  /** Show the group photo as a rounded square (chat header and group info), not a circle (lists). */
  square?: boolean;
}

/** Chat group picture: the group photo, or two members' avatars overlapping like in the design. */
export function GroupAvatar({ photoUrl, members, size = 52, square = false }: GroupAvatarProps) {
  const src = mediaSrc(photoUrl);
  if (src) {
    // The design uses a 14px corner at 40px and a 34px corner at 112px.
    const radius = square ? (size >= 100 ? 34 : 14) : size / 2;
    return <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="flex-none bg-avatar-blank object-cover" style={{ width: size, height: size, borderRadius: radius }} />;
  }
  const [a, b] = members;
  const small = Math.round(size * 0.68);
  return (
    <span className="relative inline-block flex-none" style={{ width: size, height: size }} aria-hidden="true">
      {a && <Avatar user={a} size={small} className="absolute left-0 top-0 rounded-full ring-2 ring-white" />}
      {b && <Avatar user={b} size={small} className="absolute bottom-0 right-0 rounded-full ring-2 ring-white" />}
      {!a && !b && <span className="block h-full w-full rounded-full bg-tone-5-bg" />}
    </span>
  );
}
