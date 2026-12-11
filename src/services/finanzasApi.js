import { apiClient } from "./apiClient";

export async function getClientes() {
  const { data } = await apiClient.get("obras/clientes/");
  return data;
}

export async function createCliente(payload) {
  const { data } = await apiClient.post("obras/clientes/", payload);
  return data;
}

export async function getPresupuestos() {
  const { data } = await apiClient.get("obras/presupuestos/");
  return data;
}

export async function createPresupuesto(payload) {
  const { data } = await apiClient.post("obras/presupuestos/", payload);
  return data;
}

export async function updatePresupuesto(id, payload) {
  const { data } = await apiClient.patch(`obras/presupuestos/${encodeURIComponent(id)}/`, payload);
  return data;
}