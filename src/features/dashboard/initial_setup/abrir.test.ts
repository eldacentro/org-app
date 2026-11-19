import { describe, expect, it } from 'vitest';
import { abrirConfiguracionInicial } from './abrir';

/**
 * La «Configuración inicial» crea una persona nueva y le vincula la cuenta.
 * El 18 de noviembre de 2026 le salió al secretario en una congregación con 99
 * personas, y su cuenta acabó vinculada a una persona que no existía.
 */
describe('la configuración inicial', () => {
  const base = {
    congNew: true,
    isAdmin: true,
    userLocalUid: '',
    personas: 0,
  };

  it('sí, para quien acaba de crear la congregación', () => {
    expect(abrirConfiguracionInicial(base)).toBe(true);
  });

  it('nunca a quien ya está vinculado a una persona', () => {
    expect(
      abrirConfiguracionInicial({ ...base, userLocalUid: 'cc7e1cc2' })
    ).toBe(false);
  });

  it('nunca en una congregación que ya tiene personas', () => {
    expect(abrirConfiguracionInicial({ ...base, personas: 99 })).toBe(false);
  });

  it('ni sin la marca de congregación nueva, ni a quien no administra', () => {
    expect(abrirConfiguracionInicial({ ...base, congNew: false })).toBe(false);
    expect(abrirConfiguracionInicial({ ...base, congNew: undefined })).toBe(
      false
    );
    expect(abrirConfiguracionInicial({ ...base, isAdmin: false })).toBe(false);
  });
});
