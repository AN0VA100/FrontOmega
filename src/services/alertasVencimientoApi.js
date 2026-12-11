import { apiClient } from "./apiClient";

export async function getAlertasVencimiento() {
  const { data } = await apiClient.get("obras/alertas-financieras/", {
    timeout: 15000,
  });
  return data;
}