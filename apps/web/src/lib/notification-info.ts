import type { Notification } from '@banglarmokh/contracts';
import type { TFunction } from 'i18next';
import { brand } from '@/brand';
import type { SolidIcon } from '@/components/ui/Fa';
import { paths } from './paths';

/**
 * What one piece of news looks like and where it goes. The bell list in the header and the full
 * notifications screen both use it, so they always say the same thing.
 */

/** Icon and colour of each kind of news. `text` is for a bare icon, `bg` is for a round badge. */
export const NOTIFICATION_LOOK: Record<Notification['type'], { icon: SolidIcon; text: string; bg: string }> = {
  friend_request: { icon: 'user-plus', text: 'text-amber-600', bg: 'bg-amber-600' },
  friend_accepted: { icon: 'user-group', text: 'text-ptGreen-600', bg: 'bg-ptGreen-600' },
  answer: { icon: 'circle-question', text: 'text-blue-600', bg: 'bg-blue-600' },
  reply: { icon: 'comment-dots', text: 'text-blue-600', bg: 'bg-blue-600' },
  mention: { icon: 'at', text: 'text-blue-600', bg: 'bg-blue-600' },
  solution: { icon: 'circle-check', text: 'text-ptGreen-600', bg: 'bg-ptGreen-600' },
  group_added: { icon: 'users', text: 'text-amber-600', bg: 'bg-amber-600' },
  story_link: { icon: 'link', text: 'text-purple-700', bg: 'bg-purple-700' },
  moderation: { icon: 'shield-halved', text: 'text-slate-600', bg: 'bg-slate-600' },
  call: { icon: 'phone', text: 'text-emerald-600', bg: 'bg-emerald-600' },
  job_application: { icon: 'briefcase', text: 'text-ptGreen-600', bg: 'bg-ptGreen-600' },
  application_status: { icon: 'briefcase', text: 'text-ptGreen-600', bg: 'bg-ptGreen-600' },
  job_question: { icon: 'circle-question', text: 'text-blue-600', bg: 'bg-blue-600' },
  job_answer: { icon: 'comment-dots', text: 'text-blue-600', bg: 'bg-blue-600' },
  service_booking: { icon: 'screwdriver-wrench', text: 'text-ptRed-500', bg: 'bg-ptRed-500' },
  booking_update: { icon: 'calendar-check', text: 'text-ptRed-500', bg: 'bg-ptRed-500' },
};

/** Who the news is "from". Job news about a company is sent in the name of the company, not of its owner. */
export function notificationWho(t: TFunction, n: Notification): string {
  if (n.actor) return n.actor.name;
  if (n.type === 'moderation') return brand.moderators;
  if ((n.type === 'application_status' || n.type === 'job_answer') && n.data.company) return n.data.company;
  return t('notifications.someone');
}

/** The sentence after the person's name. Every sentence is written for the type of news, never built from user text. */
export function notificationText(t: TFunction, n: Notification): string {
  const snippet = n.data.snippet?.trim() ?? '';
  const title = n.data.title?.trim() || t('notifications.text.untitled');
  switch (n.type) {
    case 'friend_request':
      return n.data.mutual ? t('notifications.text.friend_request_mutual', { count: n.data.mutual }) : t('notifications.text.friend_request');
    case 'friend_accepted':
      return t('notifications.text.friend_accepted');
    case 'answer':
      return snippet ? t('notifications.text.answer', { snippet }) : t('notifications.text.answerPlain');
    case 'reply':
      if (n.data.toComment) return snippet ? t('notifications.text.replyComment', { snippet }) : t('notifications.text.replyCommentPlain');
      return snippet ? t('notifications.text.reply', { snippet }) : t('notifications.text.replyPlain');
    case 'mention':
      return snippet ? t('notifications.text.mention', { snippet }) : t('notifications.text.mentionPlain');
    case 'solution':
      return n.data.count ? t('notifications.text.solution', { count: n.data.count }) : t('notifications.text.solutionPlain');
    case 'group_added':
      return n.data.groupName ? t('notifications.text.group_added', { groupName: n.data.groupName }) : t('notifications.text.group_addedPlain');
    case 'story_link':
      return t('notifications.text.story_link');
    case 'moderation':
      return snippet ? t('notifications.text.moderation', { snippet }) : t('notifications.text.moderationPlain');
    case 'call':
      return t('notifications.text.call');
    case 'job_application':
      return t('notifications.text.job_application', { title });
    case 'application_status':
      return t('notifications.text.application_status', { title, status: jobStatusLabel(t, n.data.status) });
    case 'job_question':
      return t('notifications.text.job_question', { title });
    case 'job_answer':
      return t('notifications.text.job_answer', { title });
    case 'service_booking':
      return t('notifications.text.service_booking', { title });
    case 'booking_update':
      return bookingUpdateText(t, n.data.status, title);
  }
}

function jobStatusLabel(t: TFunction, status: string | undefined): string {
  switch (status) {
    case 'new':
      return t('jobs.status.new');
    case 'shortlisted':
      return t('jobs.status.shortlisted');
    case 'interview':
      return t('jobs.status.interview');
    case 'hired':
      return t('jobs.status.hired');
    case 'rejected':
      return t('jobs.status.rejected');
    default:
      return t('jobs.status.new');
  }
}

function bookingUpdateText(t: TFunction, status: string | undefined, title: string): string {
  switch (status) {
    case 'accepted':
      return t('notifications.text.booking_accepted', { title });
    case 'declined':
      return t('notifications.text.booking_declined', { title });
    case 'completed':
      return t('notifications.text.booking_completed', { title });
    case 'cancelled':
      return t('notifications.text.booking_cancelled', { title });
    case 'rated':
      return t('notifications.text.booking_rated', { title });
    default:
      return t('notifications.text.booking_changed', { title });
  }
}

/** Where tapping the news goes. `null` means there is nothing to open. */
export function notificationHref(n: Notification): string | null {
  switch (n.type) {
    case 'friend_request':
      return paths.friends;
    case 'friend_accepted':
      return n.actor ? paths.profile(n.actor.id) : null;
    case 'answer':
    case 'reply':
    case 'mention':
    case 'solution':
      return n.target?.type === 'post' ? paths.post(n.target.id) : null;
    case 'group_added':
      return n.target?.type === 'chat' ? paths.chat(n.target.id) : null;
    case 'story_link':
      return n.actor ? paths.stories(n.actor.id) : null;
    case 'call':
      return n.actor ? paths.call.incoming(n.actor.id) : null;
    case 'moderation':
      // The post was hidden, so there is nothing left to open.
      return null;
    // An employer sees new applicants and questions in the company portal; the person who applied sees the job list.
    case 'job_application':
    case 'job_question':
      return paths.company;
    case 'application_status':
    case 'job_answer':
      return paths.jobs;
    case 'service_booking':
    case 'booking_update':
      return paths.bookings;
  }
}
