import type { Widen } from '../../types';
import type { pay as en } from '../en/pay';

export const pay: Widen<typeof en> = {
  tag: 'Em breve',
  items: {
    verify: { title: 'Selo de verificado', body: 'Os selos de verificado para pessoas chegam em breve.' },
    pro: { title: 'Destaque de perfil e serviços (30 dias)', body: 'O destaque de perfil e serviços chega em breve.' },
    boost: { title: 'Destaque de oferta', body: 'Mostrar uma oferta no topo da lista chega em breve.' },
  },
  soon: 'Os pagamentos ainda não estão abertos. Nada foi cobrado e nada mudou na sua conta.',
  button: 'Pagar {{price}}',
  safe: 'Nunca lhe pediremos o número do cartão, o PIN do banco ou o código MB WAY numa conversa ou publicação.',
};
