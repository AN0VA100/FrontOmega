import { AxiosError } from 'axios';
import { vi } from 'vitest';
import { apiClient } from '../src/services/apiClient';
import { useAuthStore } from '../src/stores/useAuthStore';

export function sesion(rol, extra = {}) {
  const s = { access: 'a.b.c', refresh: 'r.r.r', id_usuario: 7, username: 'demo', nombre_rol: rol, ...extra };
  useAuthStore.getState().saveSession(s);
  return s;
}

export function errorHttp(status, data = {}, config = {}) {
  return new AxiosError('fallo', 'ERR_BAD_REQUEST', config, {}, { status, data, config });
}

/**
 * Backend falso en el adaptador de axios: se ejercitan de verdad los interceptores y clientes.
 * rutas: { 'metodo ruta/': respuesta | (cuerpo, config) => respuesta }, respuesta = [status, data].
 */
export function backend(rutas) {
  const llamadas = [];
  const adaptador = vi.fn(async (config) => {
    const metodo = config.method.toLowerCase();
    const cuerpo = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    llamadas.push({ metodo, url: config.url, cuerpo, config });
    const ruta = rutas[`${metodo} ${config.url}`];
    if (ruta === undefined) throw errorHttp(404, {}, config);
    const [status, data] = typeof ruta === 'function' ? await ruta(cuerpo, config) : ruta;
    if (status === 0) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    if (status >= 400) throw errorHttp(status, data, config);
    return { status, data, headers: {}, config, request: {} };
  });
  apiClient.defaults.adapter = adaptador;
  return { llamadas, de: (metodo, url) => llamadas.filter((l) => l.metodo === metodo && l.url === url) };
}

export function enLinea(valor) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(valor);
}

export const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
export const JPG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
export function archivo(nombre, tipo, bytes, tamano) {
  const f = new File([new Uint8Array(bytes)], nombre, { type: tipo });
  if (tamano) Object.defineProperty(f, 'size', { value: tamano });
  return f;
}

/** jsdom no decodifica imágenes ni dibuja: se simulan <img> y <canvas>. */
export function simularCanvas({ ancho = 4000, alto = 3000, peso = 1000 } = {}) {
  const lienzos = [];
  vi.stubGlobal('Image', class {
    width = ancho;
    height = alto;
    set src(_) { queueMicrotask(() => this.onload()); }
  });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, drawImage() {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, tipo, calidad) {
    lienzos.push({ ancho: this.width, alto: this.height, tipo, calidad });
    cb(new Blob([new Uint8Array(peso)], { type: tipo }));
  });
  return lienzos;
}
