import { apiClient } from "./apiClient";

export async function getPagosDocumentoCompra(documentoId) {
  const { data } = await apiClient.get(
    `compras/documentos/${encodeURIComponent(documentoId)}/pagos/`
  );
  return data;
}

export async function registrarPagoCompra(documentoId, payload) {
  const { data } = await apiClient.post(
    `compras/documentos/${encodeURIComponent(documentoId)}/pagos/`,
    payload
  );
  return data;
}

export async function anularPagoCompra(pagoId, motivo_anulacion) {
  const { data } = await apiClient.post(
    `compras/pagos/${encodeURIComponent(pagoId)}/anular/`,
    { motivo_anulacion }
  );
  return data;
}