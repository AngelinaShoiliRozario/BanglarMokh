import type { Widen } from '../../types';
import type { cv as en } from '../en/cv';

export const cv: Widen<typeof en> = {
  heading: 'Criador de CV em português com 1 clique',
  live: 'Em direto',
  fields: {
    fullName: 'Nome completo',
    phone: 'Telefone (PT)',
    legalStatus: 'NIF / Situação legal',
    city: 'Cidade',
    skills: 'Competências e função',
  },
  placeholders: {
    fullName: 'O seu nome completo',
    phone: '+351 912 345 678',
    legalStatus: 'Ex.: Autorização de residência, NIF e NISS prontos',
    city: 'Ex.: Lisboa',
    skills: 'Ex.: Ajudante de cozinha, 2 anos. Português básico.',
  },
  errors: {
    fullName: 'Escreva o seu nome completo (pelo menos 2 letras).',
    phone: 'Escreva um número de telefone, por exemplo +351 912 345 678.',
    city: 'Escreva a sua cidade.',
    skills: 'Escreva as suas competências (pelo menos 2 letras).',
  },
  privacy: 'Só as empresas a que se candidatar recebem uma cópia. Nunca escreva aqui números de banco, cartão, passaporte ou contribuinte.',
  save: 'Guardar CV',
  saved: 'CV guardado.',
  preview: {
    title: 'Currículo Vitae (pré-visualização)',
    tag: 'Títulos em português',
    empty: 'O seu CV aparece aqui enquanto escreve.',
  },
  download: 'Descarregar / imprimir CV em PDF português',
  downloadHint: 'Abre-se uma janela de impressão. Escolha “Guardar como PDF”.',
  verifyPill: 'Obter selo ({{price}})',
  verifyLabel: 'Obter selo de verificado por {{price}}',
  employer: 'Painel do empregador',
  edit: 'Editar perfil',
  settings: 'Definições',
  pro: {
    tag: 'Pro',
    title: 'Destaque o seu perfil / serviço',
    body: 'Faça mais pessoas verem o seu perfil e os seus serviços.',
    upgrade: 'Melhorar',
  },
};
