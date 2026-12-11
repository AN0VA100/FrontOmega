import { apiClient } from "./apiClient";

export async function getRentabilidadObras() {
  const { data } = await apiClient.get("reportes/rentabilidad-obras/");
  return data;
}

export async function getCardexExcel(filtros = {}) {
  const { data } = await apiClient.get("reportes/exportar/cardex-excel/", {
    params: filtros,
    responseType: "blob",
    timeout: 30000,
  });
  return data;
}
