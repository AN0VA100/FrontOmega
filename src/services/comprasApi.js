
import { apiClient } from "./apiClient";

// Obtener proveedores registrados en PostgreSQL
export async function getProveedores() {
  const response = await apiClient.get(
    "compras/proveedores/"
  );

  return response.data;
}

// Registrar un proveedor nuevo
export async function createProveedor(payload) {
  const response = await apiClient.post(
    "compras/proveedores/",
    payload
  );

  return response.data;
}

// Obtener documentos de compra registrados
export async function getDocumentos() {
  const response = await apiClient.get(
    "compras/documentos/"
  );

  return response.data;
}

// Registrar una compra con sus detalles
export async function createDocumento(payload) {
  const response = await apiClient.post(
    "compras/documentos/",
    payload
  );

  return response.data;
}
