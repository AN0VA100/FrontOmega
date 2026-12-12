import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { useAuthStore } from '../src/stores/useAuthStore';

Element.prototype.scrollIntoView = () => {};
window.scrollTo = () => {};

afterEach(() => {
  cleanup();
  useAuthStore.getState().clearSession(); // el store es un singleton entre pruebas
  localStorage.clear();
});

// El structuredClone de Node no sabe copiar Blobs de jsdom (un navegador sí): se conservan por referencia
// para que IndexedDB simulado devuelva la fotografía intacta.
const clonarNativo = globalThis.structuredClone;
const clonar = (v) => {
  if (v instanceof Blob) return v;
  if (Array.isArray(v)) return v.map(clonar);
  if (v && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clonar(x)]));
  }
  return clonarNativo(v);
};
globalThis.structuredClone = clonar;
