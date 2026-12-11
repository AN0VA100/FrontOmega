import { apiClient } from "./apiClient";

export async function getObras() {
  const { data } = await apiClient.get("obras/obras/");
  return data;
}

export async function getMisObrasActivasLookup() {
  const { data } = await apiClient.get("obras/lookups/mis-obras/");
  return data;
}

export async function createObra(payload) {
  const { data } = await apiClient.post("obras/obras/", payload);
  return data;
}

export async function updateObra(id, payload) {
  const { data } = await apiClient.patch(`obras/obras/${encodeURIComponent(id)}/`, payload);
  return data;
}

export async function getClientesParaObras() {
  const { data } = await apiClient.get("obras/lookups/clientes/");
  return data;
}

export async function getTecnicosParaObras() {
  const { data } = await apiClient.get("core/lookups/tecnicos/");
  return data;
}

export async function getPresupuestosParaObras() {
  const { data } = await apiClient.get("obras/presupuestos/");
  return data;
}

export async function getHorasTrabajadas() {
  const { data } = await apiClient.get("obras/horas-trabajadas/");
  return data;
}

export async function registrarHorasTrabajadas(payload) {
  const { data } = await apiClient.post("obras/horas-trabajadas/", payload);
  return data;
}

export async function getHojasServicio() {
  const { data } = await apiClient.get("obras/hojas-servicio/");
  return data;
}

export async function registrarHojaServicio(payload) {
  const { data } = await apiClient.post("obras/hojas-servicio/", payload);
  return data;
}

export async function descargarPDFHojaServicio(id) {
  const { data } = await apiClient.get(
    `reportes/exportar/hoja-servicio-pdf/${encodeURIComponent(id)}/`,
    {
      responseType: "blob",
      timeout: 30000,
    }
  );
  return data;
}