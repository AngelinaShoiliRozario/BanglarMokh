import type { Widen } from '../../types';
import type { bookings as en } from '../en/bookings';

export const bookings: Widen<typeof en> = {
  title: 'As minhas marcações',
  tabs: {
    label: 'Marcações',
    customer: 'Eu marquei',
    provider: 'Marcaram comigo',
  },
  empty: {
    customer: 'Ainda não marcou nenhum serviço.',
    provider: 'Ainda ninguém marcou consigo.',
  },
  status: {
    requested: 'Em espera',
    accepted: 'Aceite',
    declined: 'Recusada',
    completed: 'Concluída',
    cancelled: 'Cancelada',
  },
  with: {
    customer: 'Profissional: {{name}}',
    provider: 'Cliente: {{name}}',
  },
  when: '{{day}} • {{slot}}',
  address: 'Morada: {{address}}',
  accept: 'Aceitar',
  decline: 'Recusar',
  complete: 'Marcar como feito',
  cancel: 'Cancelar marcação',
  cancelTitle: 'Cancelar esta marcação?',
  cancelBody: 'A outra pessoa recebe um aviso.',
  declineTitle: 'Recusar esta marcação?',
  declineBody: 'O cliente recebe um aviso.',
  message: 'Mensagem',
  messageLabel: 'Enviar mensagem a {{name}} sobre {{title}}',
  rate: {
    title: 'Avaliar este trabalho',
    star: 'Dar {{count}} de 5',
    yours: 'A sua avaliação: {{count}} / 5',
    theirs: 'Avaliação do cliente: {{count}} / 5',
    none: 'Ainda sem avaliação',
    thanks: 'Obrigado pela avaliação.',
  },
  addressLater: 'A morada aparece depois de aceitar.',
  safe: 'Combine o preço na conversa antes de o trabalho começar. Nunca pague adiantado a quem não conhece.',
  showMore: 'Ver mais marcações',
};
