import { apiClient } from "./apiClient";

export async function getCuentaYPagosObra(obraId) {
  const { data } = await apiClient.get(
    `obras/${encodeURIComponent(obraId)}/pagos/`
  );
  return data;
}

export async function registrarPagoObra(obraId, payload) {
  const { data } = await apiClient.post(
    `obras/${encodeURIComponent(obraId)}/pagos/`,
    payload
  );
  return data;
}

export async function anularPagoObra(pagoId, motivo_anulacion) {
  const { data } = await apiClient.post(
    `obras/pagos/${encodeURIComponent(pagoId)}/anular/`,
    { motivo_anulacion }
  );
  return data;
}

export async function getResumenAlertasFinancieras() {
  const { data } = await apiClient.get("obras/alertas-financieras/");
  return data;
}