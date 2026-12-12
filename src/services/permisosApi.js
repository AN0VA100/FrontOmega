import { apiClient } from './apiClient';

export const getMisPermisos = async () => (await apiClient.get('core/mis-permisos/')).data;
export const getMatrizPermisos = async () => (await apiClient.get('core/permisos-rol/')).data;
export const cambiarPermiso = async (payload) => (await apiClient.patch('core/permisos-rol/', payload)).data;
export const getAuditoria = async (params) => (await apiClient.get('core/auditoria/', { params })).data;
