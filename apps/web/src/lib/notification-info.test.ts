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

describe('news about papers, checks, permits and references', () => {
  const requestId = '44444444-4444-4444-8444-444444444444';
  const paper = (over: Partial<Notification>) => news({ type: 'document_request', actor: null, target: { type: 'document_request', id: requestId }, data: { company: 'Cafe Lisboa', title: 'Waiter', status: 'pending' }, ...over });

  it('sends a worker to the papers screen and a company to its shared papers', () => {
    expect(notificationHref(paper({}))).toBe('/profile/documents');
    expect(notificationHref(paper({ actor: person, data: { title: 'Waiter', status: 'allowed' } }))).toBe('/company/papers');
    expect(notificationHref(paper({ actor: person, data: { title: 'Waiter', status: 'declined' } }))).toBe('/company/papers');
  });

  it('sends a finished check to the right screen', () => {
    expect(notificationHref(news({ type: 'check_result', actor: null, target: { type: 'verification', id: requestId }, data: { status: 'approved' } }))).toBe('/profile/verify');
    expect(notificationHref(news({ type: 'check_result', actor: null, target: { type: 'company_check', id: requestId }, data: { status: 'approved' } }))).toBe('/company/checks');
    expect(notificationHref(news({ type: 'permit_ending', actor: null, target: null, data: { count: 12 } }))).toBe('/profile/verify');
    expect(notificationHref(news({ type: 'reference_answer', actor: null, target: null, data: { status: 'confirmed', company: 'Cafe Lisboa', name: 'Rui' } }))).toBe('/profile/verify');
  });

  it('has an icon for each of them', () => {
    for (const type of ['document_request', 'check_result', 'permit_ending', 'reference_answer'] as const) {
      expect(NOTIFICATION_LOOK[type].icon.length).toBeGreaterThan(1);
    }
  });

  for (const lang of ['en', 'bn', 'pt'] as const) {
    it(`says each of them in ${lang} without leftover placeholders`, async () => {
      await i18n.changeLanguage(lang);
      const t = i18n.t.bind(i18n);
      const all: Notification[] = [
        paper({}),
        paper({ actor: person, data: { title: 'Waiter', status: 'allowed' } }),
        paper({ actor: person, data: { title: 'Waiter', status: 'declined' } }),
        ...(['approved', 'rejected', 'revoked'] as const).flatMap((status) => [
          news({ type: 'check_result', actor: null, target: { type: 'verification', id: requestId }, data: { status } }),
          news({ type: 'check_result', actor: null, target: { type: 'company_check', id: requestId }, data: { status } }),
        ]),
        news({ type: 'permit_ending', actor: null, target: null, data: { count: 1 } }),
        news({ type: 'permit_ending', actor: null, target: null, data: { count: 12 } }),
        news({ type: 'reference_answer', actor: null, target: null, data: { status: 'confirmed', company: 'Cafe Lisboa', name: 'Rui' } }),
        news({ type: 'reference_answer', actor: null, target: null, data: { status: 'declined', company: 'Cafe Lisboa', name: 'Rui' } }),
      ];
      const lines = all.map((n) => notificationText(t, n));
      for (const line of lines) {
        expect(line).not.toContain('{{');
        expect(line.length).toBeGreaterThan(10);
      }
      // The job title and the company name are written into the sentence, and every sentence is different.
      expect(lines[0]).toContain('Waiter');
      expect(lines[11]).toContain('Cafe Lisboa');
      expect(lines[10]).toContain('12');
      expect(new Set(lines).size).toBe(lines.length);
      await i18n.changeLanguage('en');
    });
  }
});
