import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'Menu principal',
    home: 'Início',
    jobs: 'Emprego',
    services: 'Serviços',
    chat: 'Conversas',
    chatUnread: 'Conversas, {{count}} por ler',
    jobsNew: 'Emprego, há novidades',
    servicesNew: 'Serviços, há novidades',
    groups: 'Grupos',
    post: 'Publicar',
    addPost: 'Adicionar publicação',
    friends: 'Amigos',
    friendsNew: 'Amigos, há novos pedidos',
  },
  tabs: {
    label: 'Secções',
    community: 'Comunidade',
  },
  header: {
    home: 'Ir para o início',
    notifications: 'Notificações',
    notificationsNew: 'Notificações, {{count}} novas',
    profile: 'O seu perfil',
    search: 'Pesquisar',
  },
  mode: {
    group: 'Escolha um modo',
    worker: 'Trabalhador / Utilizador',
    company: 'Empresa / Agência',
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
