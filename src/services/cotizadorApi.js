import { apiClient } from "./apiClient";

const idValido = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Identificador inválido.");
  return id;
};

const data = (response) => response.data;
export const normalizarLista = (value) =>
  Array.isArray(value) ? value : Array.isArray(value?.results) ? value.results : [];

export const TIPOS_COTIZACION = Object.freeze([
  { value: "MATERIAL", label: "Material de bodega" },
  { value: "MANO_OBRA", label: "Mano de obra (horas)" },
  { value: "GASTO_DIRECTO", label: "Gasto directo" },
]);

export const consultarPresupuesto = (id) =>
  apiClient.get(`obras/presupuestos/${idValido(id)}/`).then(data);

export const listarPresupuestos = () =>
  apiClient.get("obras/presupuestos/").then(data);

export const crearPresupuesto = (payload) =>
  apiClient.post("obras/presupuestos/", payload).then(data);

export const actualizarPresupuesto = (id, payload) =>
  apiClient.patch(`obras/presupuestos/${idValido(id)}/`, payload).then(data);

export const listarPartidas = (id) =>
  apiClient.get(`obras/presupuestos/${idValido(id)}/detalles/`).then(data);

export const agregarPartida = (id, payload) =>
  apiClient.post(`obras/presupuestos/${idValido(id)}/detalles/`, payload).then(data);

export const borrarPartida = (idPartida) =>
  apiClient.delete(`obras/presupuestos/detalles/${idValido(idPartida)}/`).then(data);

export const sugerirPrecio = (id, { margen_objetivo, imprevistos, aplicar = false }) =>
  apiClient
    .post(`obras/presupuestos/${idValido(id)}/sugerir-precio/`, {
      margen_objetivo,
      imprevistos,
      aplicar,
    })
    .then(data);

export const aprobarYCrearObra = (
  id,
  { tecnico_id = null, tipo_servicio, fecha_vencimiento_cuenta = null }
) =>
  apiClient
    .post(`obras/presupuestos/${idValido(id)}/aprobar/`, {
      tecnico_id,
      tipo_servicio,
      fecha_vencimiento_cuenta,
    })
    .then(data);

export const buscarArticulosActivos = () =>
  apiClient.get("logistica/lookups/articulos-activos/").then(data);

export const buscarTecnicos = () =>
  apiClient.get("core/lookups/tecnicos/").then(data);

export const consultarRentabilidad = (idObra) =>
  apiClient.get(`obras/${idValido(idObra)}/rentabilidad/`).then(data);

export function mensajeApi(error) {
  if (error?.response?.status === 401) return "La sesión ha vencido. Inicia sesión otra vez.";
  if (error?.response?.status === 403) return "Tu rol no tiene permisos para esta operación.";
  const detail = error?.response?.data;
  if (typeof detail === "string") return detail;
  if (typeof detail?.detail === "string") return detail.detail;
  if (Array.isArray(detail?.errores)) return detail.errores.join(" · ");
  if (detail && typeof detail === "object") {
    return Object.entries(detail)
      .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
      .join(" · ");
  }
  return error?.message || "No fue posible completar la operación.";
}