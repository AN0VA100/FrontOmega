import { apiClient } from "./apiClient";

// Indicadores consolidados directamente en Django / PostgreSQL.
export async function getDashboardKPIs() {
  const { data } = await apiClient.get("reportes/dashboard-kpis/");
  return data;
}

// Artículos bajo o igual al stock mínimo.
export async function getAlertasStock() {
  const { data } = await apiClient.get("reportes/alertas-stock/");
  return data;
}
