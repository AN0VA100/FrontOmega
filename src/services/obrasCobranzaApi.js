import { apiClient } from "./apiClient";

export async function getObrasParaCobrar() {
  const [{ data: obras }, { data: clientes }] = await Promise.all([
    apiClient.get("obras/obras/"),
    apiClient.get("obras/clientes/"),
  ]);

  const clientesMap = new Map(
    (Array.isArray(clientes) ? clientes : []).map((c) => [c.id, c])
  );

  const resultados = await Promise.all(
    (Array.isArray(obras) ? obras : []).map(async (obra) => {
      try {
        const { data: cuenta } = await apiClient.get(
          `obras/${encodeURIComponent(obra.id)}/pagos/`
        );
        const cliente = clientesMap.get(obra.id_cliente);
        return {
          ...obra,
          cliente_nombre: cliente?.razon_social || `Cliente #${obra.id_cliente}`,
          cliente_rut: cliente?.rut || "",
          cuenta,
        };
      } catch (err) {
        if (err?.response?.status === 404) {
          return null;
        }
        throw err;
      }
    })
  );

  return resultados.filter(Boolean);
}

export async function aprobarPresupuestoYGenerarCuenta(presupuestoId, payload) {
  const { data } = await apiClient.post(
    `obras/presupuestos/${encodeURIComponent(presupuestoId)}/aprobar/`,
    payload
  );
  return data;
}

export async function registrarCobroObra(obraId, payload) {
  const { data } = await apiClient.post(
    `obras/${encodeURIComponent(obraId)}/pagos/`,
    payload
  );
  return data;
}