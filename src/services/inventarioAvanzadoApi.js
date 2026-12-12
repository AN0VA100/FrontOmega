import { apiClient } from './apiClient';

const data = async (promesa) => (await promesa).data;

export const getMermas = (estado) => data(apiClient.get('logistica/mermas/', { params: estado ? { estado } : {} }));
export const crearMerma = (payload) => data(apiClient.post('logistica/mermas/', payload));
export const resolverMerma = (id, payload) =>
  data(apiClient.post(`logistica/mermas/${encodeURIComponent(id)}/resolver/`, payload));
export function subirEvidenciaMerma(blob, nombre) {
  const formulario = new FormData();
  formulario.append('foto', blob, nombre);
  return data(apiClient.post('logistica/mermas/evidencia/', formulario, { timeout: 45000 }));
}
export const crearCambio = (payload) => data(apiClient.post('logistica/cambios/', payload));
export const getConteos = () => data(apiClient.get('logistica/conteos/'));
export const crearConteo = (payload) => data(apiClient.post('logistica/conteos/', payload));
export const exportarConteos = (formato) =>
  data(apiClient.get('reportes/exportar/conteos/', { params: { formato }, responseType: 'blob', timeout: 30000 }));
export const buscarArticulos = (search) => data(apiClient.get('logistica/articulos/', { params: { search } }));
export const getArticulo = (id) => data(apiClient.get(`logistica/articulos/${encodeURIComponent(id)}/`));
export const actualizarMargen = (id, margen_porcentaje) =>
  data(apiClient.patch(`logistica/articulos/${encodeURIComponent(id)}/`, { margen_porcentaje }));
