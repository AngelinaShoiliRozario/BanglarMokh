import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'Menu principal',
    home: 'Início',
    jobs: 'Emprego',
    services: 'Serviços',
    chat: 'Conversas',
    profile: 'CV/Perfil',
    chatUnread: 'Conversas, {{count}} por ler',
    jobsNew: 'Emprego, há novidades',
    servicesNew: 'Serviços, há novidades',
  },
  header: {
    home: 'Ir para o início',
    location: 'Lisboa e todo o Portugal',
    language: 'Mudar o idioma para {{name}}',
    notifications: 'Notificações',
    notificationsNew: 'Notificações, {{count}} novas',
    messages: 'Mensagens',
    messagesNew: 'Mensagens, {{count}} por ler',
    markAll: 'Marcar tudo como lido',
    seeAll: 'Ver todas as notificações',
    none: 'Ainda não há novidades.',
  },
  mode: {
    label: 'Modo:',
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
