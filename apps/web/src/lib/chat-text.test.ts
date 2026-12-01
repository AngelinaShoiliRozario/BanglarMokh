import type { Conversation } from '@banglarmokh/contracts';
import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { previewText, systemText } from './chat-text';

let t: TFunction;
beforeAll(async () => {
  await i18n.changeLanguage('en');
  t = i18n.getFixedT('en') as unknown as TFunction;
});

type Last = NonNullable<Conversation['lastMessage']>;
const chat = (kind: 'direct' | 'group', last: Partial<Last> | null): Conversation =>
  ({
    id: 'c1',
    kind,
    lastMessage: last ? { senderId: 'other', senderName: 'Farhana Akter', type: 'text', text: 'Hello', ...last } : null,
  }) as unknown as Conversation;

describe('systemText (group events written by the server)', () => {
  it('turns the short codes into sentences, with the first name of the person who did it', () => {
    expect(systemText(t, 'created', 'Rafi Ahmed', false)).toBe('Rafi created this group');
    expect(systemText(t, 'left', 'Rafi Ahmed', false)).toBe('Rafi left the group');
    expect(systemText(t, 'added:Nusrat', 'Rafi Ahmed', false)).toBe('Rafi added Nusrat');
    expect(systemText(t, 'removed:Arif', 'Rafi Ahmed', false)).toBe('Rafi removed Arif');
  });

  it('says "You" when you did it', () => {
    expect(systemText(t, 'left', 'Rafi Ahmed', true)).toBe('You left the group');
    expect(systemText(t, 'added:Nusrat', 'Rafi Ahmed', true)).toBe('You added Nusrat');
  });

  it('shows nothing for a code it does not know (and never shows the raw code)', () => {
    expect(systemText(t, 'something-new', 'Rafi', false)).toBeNull();
    expect(systemText(t, null, 'Rafi', false)).toBeNull();
  });
});

describe('previewText (the grey line in the chat list)', () => {
  it('says so when there are no messages', () => {
    expect(previewText(t, chat('direct', null), 'me')).toBe('No messages yet');
  });

  it('shows the plain text of a one-to-one chat', () => {
    expect(previewText(t, chat('direct', { text: 'See you at 5' }), 'me')).toBe('See you at 5');
  });

  it('puts the first name in front in a group', () => {
    expect(previewText(t, chat('group', { text: 'Rehearsal moved' }), 'me')).toBe('Farhana: Rehearsal moved');
  });

  it('puts "You" in front of your own message', () => {
    expect(previewText(t, chat('direct', { senderId: 'me', text: 'On my way' }), 'me')).toBe('You: On my way');
  });

  it('describes a photo, a video and a voice message instead of showing a file name', () => {
    expect(previewText(t, chat('direct', { type: 'photo', text: null }), 'me')).toContain('Photo');
    expect(previewText(t, chat('direct', { type: 'video', text: null }), 'me')).toContain('Video');
    expect(previewText(t, chat('direct', { type: 'voice', text: null }), 'me')).toContain('Voice message');
  });

  it('says a post was sent to you', () => {
    expect(previewText(t, chat('direct', { type: 'post', text: null }), 'me')).toBe('Sent you a post');
  });

  it('writes a group event as a sentence', () => {
    expect(previewText(t, chat('group', { type: 'system', text: 'added:Nusrat', senderId: 'other', senderName: 'Farhana Akter' }), 'me')).toBe('Farhana added Nusrat');
  });
});
