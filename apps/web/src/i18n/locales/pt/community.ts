import type { Widen } from '../../types';
import type { community as en } from '../en/community';

export const community: Widen<typeof en> = {
  switchLabel: 'Amigos ou grupos',
  friendsNew_one: 'Amigos, {{count}} novo pedido',
  friendsNew_other: 'Amigos, {{count}} novos pedidos',
};
