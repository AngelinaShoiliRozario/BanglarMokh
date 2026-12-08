import type { Notification } from '@banglarmokh/contracts';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { NOTIFICATION_LOOK, notificationHref, notificationText } from './notification-info';

const person = { id: '11111111-1111-4111-8111-111111111111', name: 'Jannat Ara', avatarUrl: null, city: 'Porto' };
const postId = '22222222-2222-4222-8222-222222222222';

function news(over: Partial<Notification>): Notification {
  return { id: '33333333-3333-4333-8333-333333333333', type: 'mention', actor: person, target: { type: 'post', id: postId }, data: {}, read: false, createdAt: '2026-12-01T10:00:00.000Z', ...over } as Notification;
}

describe('news: someone mentioned me in a comment', () => {
  it('has an icon like the other comment news', () => {
    expect(NOTIFICATION_LOOK.mention.icon).toBe('at');
  });

  it('opens the post when tapped', () => {
    expect(notificationHref(news({}))).toBe(`/post/${postId}`);
    expect(notificationHref(news({ target: null }))).toBeNull();
  });

  for (const lang of ['en', 'bn', 'pt'] as const) {
    it(`says it in ${lang}, with the start of the comment only when it is public`, async () => {
      await i18n.changeLanguage(lang);
      const t = i18n.t.bind(i18n);
      const withText = notificationText(t, news({ data: { snippet: 'Thanks for the tip' } }));
      const plain = notificationText(t, news({ data: {} }));
      expect(withText).toContain('Thanks for the tip');
      expect(plain).not.toContain('{{');
      expect(plain.length).toBeGreaterThan(10);
      expect(withText).not.toBe(plain);
      await i18n.changeLanguage('en');
    });
  }

  it('reads naturally in English', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(notificationText(t, news({ data: { snippet: 'Thanks' } }))).toBe('mentioned you in a comment: “Thanks”');
    expect(notificationText(t, news({}))).toBe('mentioned you in a comment.');
  });
});
