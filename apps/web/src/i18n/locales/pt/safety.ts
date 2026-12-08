import type { Widen } from '../../types';
import type { safety as en } from '../en/safety';

export const safety: Widen<typeof en> = {
  title: 'Proteja-se de burlas',
  intro: 'Algumas ofertas nas publicações são falsas. Leia estas cinco regras antes de responder a qualquer oferta.',
  rulesLabel: 'Cinco regras de segurança',
  rules: {
    noFee: { title: 'Nunca pague para conseguir trabalho', body: 'Um empregador a sério não pede dinheiro por um emprego, um contrato ou um visto. Se alguém pedir, é uma burla.' },
    noNumbers: { title: 'Guarde os números secretos', body: 'Nunca publique nem envie o seu número de banco, cartão, passaporte, título de residência ou contribuinte a quem não conhece.' },
    seeFirst: { title: 'Veja antes de pagar', body: 'Para um quarto, conheça o dono e veja o quarto primeiro. Não envie um depósito a um desconhecido.' },
    verified: { title: 'Procure o visto de verificada', body: 'As empresas com o visto de verificada foram confirmadas pela nossa equipa. As publicações do feed não são verificadas.' },
    report: { title: 'Denuncie e bloqueie', body: 'Algo parece estranho? Use Denunciar na publicação, no emprego ou na pessoa. Também pode bloquear.' },
  },
  paid: 'Já pagou? Pare de pagar. Guarde todas as mensagens e recibos, e avise o seu banco e a polícia.',
};
