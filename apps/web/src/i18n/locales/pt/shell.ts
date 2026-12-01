import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'Menu principal',
    home: 'Início',
    groups: 'Grupos',
    post: 'Publicar',
    addPost: 'Adicionar publicação',
    chats: 'Conversas',
    chatsUnread: 'Conversas, {{count}} por ler',
    friends: 'Amigos',
    friendsNew: 'Amigos, novos pedidos',
  },
  notFound: {
    title: 'Página não encontrada',
    body: 'Esta página não existe ou mudou de sítio.',
    home: 'Ir para o início',
  },
  boundary: {
    title: 'Algo correu mal',
    body: 'Não foi possível abrir este ecrã. Os seus dados estão seguros. Tente de novo.',
    reload: 'Recarregar',
  },
};
