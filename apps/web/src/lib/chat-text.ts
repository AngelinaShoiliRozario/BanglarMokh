import type { Conversation } from '@banglarmokh/contracts';
import type { TFunction } from 'i18next';
import { firstName } from './people';

/**
 * The server writes short codes for group events ("created", "added:Nusrat", "left", "removed:Arif").
 * The screen turns them into a sentence in the language of the person reading.
 * An unknown code returns null and the line is not shown.
 */
export function systemText(t: TFunction, code: string | null, actorName: string, actorIsMe: boolean): string | null {
  const name = actorIsMe ? t('common.you') : firstName(actorName);
  if (code === 'created') return t('chats.system.created', { name });
  if (code === 'left') return t('chats.system.left', { name });
  if (code?.startsWith('added:')) return t('chats.system.added', { name, who: code.slice(6) });
  if (code?.startsWith('removed:')) return t('chats.system.removed', { name, who: code.slice(8) });
  return null;
}

/** The grey line under a chat name in the chat list ("Farhana: Rehearsal moved to Saturday"). */
export function previewText(t: TFunction, chat: Conversation, meId: string): string {
  const last = chat.lastMessage;
  if (!last) return t('chats.noMessages');
  const mine = last.senderId === meId;
  if (last.type === 'system') return systemText(t, last.text, last.senderName, mine) ?? '';

  let body: string;
  switch (last.type) {
    case 'photo':
      body = t('common.media.photo');
      break;
    case 'video':
      body = t('common.media.video');
      break;
    case 'voice':
      body = t('chats.preview.voice');
      break;
    case 'post':
      if (!mine && chat.kind === 'direct') return t('chats.preview.sentPost');
      body = t('chats.preview.post');
      break;
    default:
      body = last.text ?? '';
  }
  if (mine) return t('chats.preview.you', { text: body });
  if (chat.kind === 'group') return t('chats.preview.from', { name: firstName(last.senderName), text: body });
  return body;
}
