import { apiClient } from "./services/apiClient";

export const errorMessage = (data, status) => {
  if (Array.isArray(data?.errores) && data.errores.length > 0) {
    return data.errores.join(" · ");
  }
  if (data?.detail) return String(data.detail);
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
      .join(" · ")
      .slice(0, 450);
  }
  return `Error HTTP ${status}`;
};

export function normalizeAxiosError(error) {
  if (error?.message === "La sesión ha vencido. Inicia sesión nuevamente.") {
    return error;
  }
  if (error?.response) {
    return new Error(errorMessage(error.response.data, error.response.status));
  }
  return new Error("No fue posible conectar con Django.");
}

async function requestWithAxios(method, endpoint, payload, config = {}) {
  try {
    const response = await apiClient.request({
      method,
      url: endpoint,
      ...(payload !== undefined ? { data: payload } : {}),
      ...config,
    });
    return response.data;
  } catch (error) {
    throw normalizeAxiosError(error);
  }
}

export const login = async (username, password) => {
  try {
    const response = await apiClient.post("core/auth/login/", {
      username,
      password,
    });
    return response.data;
  } catch (error) {
    if (error.response) {
      throw new Error(errorMessage(error.response.data, error.response.status));
    }
    throw new Error("No se pudo conectar con Django. Comprueba que el backend esté funcionando.");
  }
};

export const getUsers = (params) =>
  requestWithAxios("GET", "core/usuarios/", undefined, { params });

export const getRoles = () =>
  requestWithAxios("GET", "core/roles/");

export const createUser = (payload) =>
  requestWithAxios("POST", "core/usuarios/", payload);

export const editUser = (id, payload) =>
  requestWithAxios("PATCH", `core/usuarios/${encodeURIComponent(id)}/`, payload);

export const listResult = (data) =>
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];