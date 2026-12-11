import { apiClient } from './apiClient';

// Ruta adaptada al proyecto FYAG: /api/obras/obras/:id/*
export async function consultarRentabilidadObra(obraId) {
  const { data } = await apiClient.get(`obras/${encodeURIComponent(obraId)}/rentabilidad/`);
  return data;
}
export async function consultarGastosObra(obraId) {
  const { data } = await apiClient.get(`obras/${encodeURIComponent(obraId)}/gastos/`);
  return data;
}
export async function rendirGastoObra(obraId, payload) {
  const { data } = await apiClient.post(`obras/${encodeURIComponent(obraId)}/gastos/`, payload);
  return data;
}
export async function validarGastoObra(gastoId, estado_aprobacion) {
  const { data } = await apiClient.patch(`obras/gastos/${encodeURIComponent(gastoId)}/validar/`, { estado_aprobacion });
  return data;
}
