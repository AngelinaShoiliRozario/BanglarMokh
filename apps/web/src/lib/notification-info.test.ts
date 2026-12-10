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
        ...(['approved', 'rejected', 'revoked', 'expired'] as const).flatMap((status) => [
          news({ type: 'check_result', actor: null, target: { type: 'verification', id: requestId }, data: { status } }),
          news({ type: 'check_result', actor: null, target: { type: 'company_check', id: requestId }, data: { status } }),
        ]),
        news({ type: 'check_result', actor: null, target: { type: 'company_check', id: requestId }, data: { status: 'ending' } }),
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
      expect(lines[14]).toContain('Cafe Lisboa');
      expect(lines[13]).toContain('12');
      expect(new Set(lines).size).toBe(lines.length);
      await i18n.changeLanguage('en');
    });
  }
});

describe('news about a check that ran out or ends soon', () => {
  const checkId = '55555555-5555-4555-8555-555555555555';
  const check = (targetType: string, status: string) => news({ type: 'check_result', actor: null, target: { type: targetType, id: checkId }, data: { status } });

  it('never reads like a refusal when the time is over (the old bug: anything unknown said "could not finish")', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(notificationText(t, check('verification', 'expired'))).toBe('says your tick ran out. Send the new paper to get it back.');
    expect(notificationText(t, check('company_check', 'expired'))).toBe('says a check of your company ran out. Send the new paper to keep the verified mark.');
    expect(notificationText(t, check('company_check', 'ending'))).toBe('says a check of your company ends soon. Send the new paper before it ends.');
    for (const status of ['expired', 'ending', 'something-new']) {
      for (const target of ['verification', 'company_check']) {
        expect(notificationText(t, check(target, status))).not.toMatch(/could not finish/);
      }
    }
  });

  it('gives a word we do not know a neutral sentence, for a person and for a company', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(notificationText(t, check('verification', 'something-new'))).toBe('has news about your check. Open it to see.');
    expect(notificationText(t, check('company_check', 'something-new'))).toBe('has news about a check of your company. Open it to see.');
    expect(notificationText(t, news({ type: 'check_result', actor: null, target: null, data: {} }))).toBe('has news about your check. Open it to see.');
  });

  it('opens the check screen of the right side', () => {
    expect(notificationHref(check('company_check', 'ending'))).toBe('/company/checks');
    expect(notificationHref(check('company_check', 'expired'))).toBe('/company/checks');
    expect(notificationHref(check('verification', 'expired'))).toBe('/profile/verify');
  });

  for (const lang of ['bn', 'pt'] as const) {
    it(`says every status in ${lang}, each one different and without leftover placeholders`, async () => {
      await i18n.changeLanguage(lang);
      const t = i18n.t.bind(i18n);
      const lines = ['approved', 'rejected', 'revoked', 'expired', 'ending', 'unknown'].flatMap((status) => [
        notificationText(t, check('verification', status)),
        notificationText(t, check('company_check', status)),
      ]);
      for (const line of lines) {
        expect(line).not.toContain('{{');
        expect(line.length).toBeGreaterThan(10);
      }
      // A person has no "ending" news (that is the permit reminder), so it falls back to the neutral sentence, like "unknown".
      expect(new Set(lines).size).toBe(lines.length - 1);
      await i18n.changeLanguage('en');
    });
  }
});

describe('news that a company page was suspended', () => {
  const companyId = '66666666-6666-4666-8666-666666666666';
  const suspended = (data: Notification['data']) => news({ type: 'moderation', actor: null, target: { type: 'company', id: companyId }, data });

  it('has its own sentence (it is not "something you wrote") and opens the company page', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(notificationText(t, suspended({ snippet: 'Mark Farm Lda' }))).toBe('suspended your company page after several people reported fees: “Mark Farm Lda”. A person will look at the case.');
    expect(notificationText(t, suspended({}))).toBe('suspended your company page after several people reported fees. A person will look at the case.');
    expect(notificationHref(suspended({ snippet: 'Mark Farm Lda' }))).toBe(`/companies/${companyId}`);
  });

  it('keeps the old sentence and "nothing to open" for a hidden post, job or service', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.t.bind(i18n);
    for (const type of ['post', 'job', 'service']) {
      const n = news({ type: 'moderation', actor: null, target: { type, id: companyId }, data: { snippet: 'Hello' } });
      expect(notificationText(t, n)).toBe('hid something you wrote after several people reported it: “Hello”');
      expect(notificationHref(n)).toBeNull();
    }
  });

  for (const lang of ['bn', 'pt'] as const) {
    it(`says it in ${lang}, with and without the page name`, async () => {
      await i18n.changeLanguage(lang);
      const t = i18n.t.bind(i18n);
      const withName = notificationText(t, suspended({ snippet: 'Mark Farm Lda' }));
      const plain = notificationText(t, suspended({}));
      expect(withName).toContain('Mark Farm Lda');
      expect(plain).not.toContain('{{');
      expect(withName).not.toBe(plain);
      expect(withName).not.toBe(notificationText(t, news({ type: 'moderation', actor: null, data: { snippet: 'Mark Farm Lda' } })));
      await i18n.changeLanguage('en');
    });
  }
});
