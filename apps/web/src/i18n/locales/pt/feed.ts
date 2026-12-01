import type { Widen } from '../../types';
import type { feed as en } from '../en/feed';

export const feed: Widen<typeof en> = {
  tabsLabel: 'Secções do feed',
  tabs: { community: 'Comunidade', jobs: 'Emprego', services: 'Serviços' },
  search: 'Pesquisar pessoas',
  notifications: 'Notificações',
  notificationsNew: 'Notificações, {{count}} novas',
  yourProfile: 'O seu perfil',
  portal: '{{name}} é um portal verificado à parte. Os seus ecrãs serão desenhados a seguir.',
  yourStory: 'A sua história',
  addStory: 'Adicionar à sua história',
  storyOf: 'História de {{name}}',
  storiesLabel: 'Histórias',
  composer: 'Em que está a pensar, {{name}}?',
  composerLabel: 'Criar publicação',
  photo: 'Foto',
  video: 'Vídeo',
  askHelp: 'Pedir ajuda',
  notice: '<b>As ofertas nas publicações não são verificadas.</b> Os empregos e serviços verificados estão nos seus próprios portais.',
  openJobs: 'Abrir Emprego',
  openServices: 'Abrir Serviços',
  empty: 'O seu feed está vazio. Entre num grupo ou adicione amigos para ver publicações aqui.',
  showMore: 'Ver mais publicações',
  searchPage: {
    title: 'Pesquisar pessoas',
    placeholder: 'Escreva um nome',
    hint: 'Escreva pelo menos 2 letras.',
    none: 'Ninguém encontrado com este nome.',
    label: 'Pesquisar por nome',
  },
};
