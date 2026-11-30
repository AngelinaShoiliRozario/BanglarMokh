import { describe, expect, it } from 'vitest';
import { containsSensitiveNumber } from '../src/lib/sensitive.js';

describe('sensitive number guard', () => {
  it.each([
    'My card is 4111 1111 1111 1111 please help',
    'IBAN PT50 0002 0123 1234 5678 9015 4',
    'passport number N1234567 expires soon',
    'my passaporte: AB123456',
    'meu NIF 123456789',
    'NISS 12345678901 is mine',
    'conta bancária 0035 1234 5678 9',
    'bank account number 0035-1234-5678-9',
    'residence card no. 123 456 789',
    'আমার পাসপোর্ট নম্বর A01234567',
    'পাসপোর্ট 12345678',
    'Here it is: A01234567',
  ])('blocks: %s', (text) => {
    expect(containsSensitiveNumber(text)).toBe(true);
  });

  it.each([
    'I have 3 years of experience and 2 children',
    'Call me on 912345678 tonight',
    'The bus 758 stops near Colombo',
    'Rent is 450 euros per month, deposit 900',
    'Appointment on 12/05/2025 at 10:30',
    'passport office opens at 9, bring 2 photos 35x45mm',
    'Where can I get a NIF? It costs 20 euros in 2024',
    'AIMA 2024 news: new rules',
    'Room near Martim Moniz, T2, 700 euros',
    'passport appointment 20/12/2025 at 10:30',
    'My flight TP1234 lands at 8',
  ])('allows: %s', (text) => {
    expect(containsSensitiveNumber(text)).toBe(false);
  });
});
