import type { Country } from '@/lib/api/endpoints';

/** Small flags for the country picker on the login screen. */
export function Flag({ country }: { country: Country }) {
  if (country === 'PT') {
    return (
      <svg aria-hidden="true" width="24" height="16" viewBox="0 0 24 16">
        <rect width="24" height="16" rx="3" fill="#E04B35" />
        <rect width="10" height="16" rx="3" fill="#0F6B4F" />
        <rect x="6" width="4" height="16" fill="#0F6B4F" />
        <circle cx="10" cy="8" r="3.4" fill="#F2C94C" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" width="24" height="16" viewBox="0 0 24 16">
      <rect width="24" height="16" rx="3" fill="#0F6B4F" />
      <circle cx="10.5" cy="8" r="4.6" fill="#E04B35" />
    </svg>
  );
}
