import { apiClient } from "./services/apiClient";
import { mensajeErrorHttp } from "./utils/httpErrors";

export function normalizeAxiosError(error) {
  return new Error(mensajeErrorHttp(error));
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
    throw normalizeAxiosError(error);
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