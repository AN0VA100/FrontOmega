// Sustituye al antiguo tests/smoke.mjs (seeds, roles y contratos HTTP) y cubre sesión y apiClient.
import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { createUser, editUser, getRoles, getUsers, listResult, login } from '../src/api';
import { ACCESS, costWork, money, NORMALIZE_ROLE, ROLES, seed } from '../src/data';
import { apiClient } from '../src/services/apiClient';
import { useAuthStore } from '../src/stores/useAuthStore';
import { backend, errorHttp, sesion } from './helpers';

const jwt = (claims) => `x.${btoa(JSON.stringify(claims))}.y`;

describe('datos y contratos base', () => {
  // A01 | Semillas de demostración y mapa de accesos por rol | 6 roles y cálculos esperados | Consulta sin inventario y Técnico sin módulos ERP
  it('mantiene semillas y matriz de accesos', () => {
    const demo = seed();
    expect([demo.items.length, demo.works.length, demo.movements.length]).toEqual([8, 3, 3]);
    expect(money(8379)).toBe('$ 8.379');
    expect(costWork(demo.works[0])).toBe(0);
    expect(ROLES).toHaveLength(6);
    expect(NORMALIZE_ROLE.Técnico).toBe('Técnico en Terreno');
    expect(ACCESS.Consulta).not.toContain('inventory');
    expect(ACCESS['Técnico en Terreno']).toEqual([]);
  });

  // A07 | Contratos HTTP de usuarios y roles | Login, listar, crear y editar usan rutas relativas con barra final y Bearer | Un 403 llega como mensaje legible
  it('respeta los contratos del backend', async () => {
    const api = backend({
      'post core/auth/login/': [200, { access: 'acc' }], 'get core/usuarios/': [200, [{ id_usuario: 5 }]],
      'get core/roles/': [403, {}], 'post core/usuarios/': [201, {}], 'patch core/usuarios/5/': [200, {}],
    });
    expect((await login('admin', 'x')).access).toBe('acc');
    sesion('Administrador General', { access: 'tok' });
    expect(listResult(await getUsers())).toHaveLength(1);
    await expect(getRoles()).rejects.toThrow(/permiso/);
    await createUser({ username: 'a' });
    await editUser(5, { estado_activo: true });
    expect(api.llamadas.map((l) => l.url.endsWith('/'))).not.toContain(false);
    expect(api.llamadas[1].config.headers.get('Authorization')).toBe('Bearer tok');
  });
});

describe('useAuthStore', () => {
  // A07 | Persistencia y cierre de sesión | Guarda claims decodificados del JWT en localStorage | clearSession y saveSession(null) borran todo
  it('guarda y limpia la sesión', () => {
    useAuthStore.getState().saveSession({ access: jwt({ nombre_rol: 'Consulta', user_id: 1 }), refresh: 'r' });
    expect(useAuthStore.getState().session.claims.nombre_rol).toBe('Consulta');
    expect(localStorage.getItem('omega_auth_session')).toContain('refresh');
    useAuthStore.getState().clearSession();
    expect([useAuthStore.getState().session, localStorage.getItem('omega_auth_session')]).toEqual([null, null]);
    useAuthStore.getState().saveSession(null);
    expect(useAuthStore.getState().session).toBeNull();
  });

  // A08 | Sesión almacenada corrupta o manipulada | Una sesión válida se restaura al recargar | JSON roto, sin access o token ilegible no rompen la app
  it('tolera almacenamiento corrupto', async () => {
    const cargar = async (raw) => {
      localStorage.setItem('omega_auth_session', raw);
      vi.resetModules();
      return (await import('../src/stores/useAuthStore')).useAuthStore.getState().session;
    };
    expect(await cargar('{roto')).toBeNull();
    expect(await cargar('{"refresh":"r"}')).toBeNull();
    expect((await cargar('{"access":"basura"}')).claims).toBeNull();
  });
});

describe('apiClient: 401 y refresh', () => {
  // A07 | Renovación automática única para peticiones concurrentes | Dos 401 comparten un refresh y se reintentan con el token nuevo | No se hacen dos renovaciones
  it('renueva el token una sola vez', async () => {
    sesion('Consulta', { access: 'viejo' });
    const ruta = (_, c) => (c.headers.get('Authorization') === 'Bearer nuevo' ? [200, 'ok'] : [401, {}]);
    backend({ 'get obras/obras/': ruta });
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access: 'nuevo', refresh: 'r2' } });
    const res = await Promise.all([apiClient.get('obras/obras/'), apiClient.get('obras/obras/')]);
    expect(res.map((r) => r.data)).toEqual(['ok', 'ok']);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe('/api/core/auth/refresh/');
    expect(useAuthStore.getState().session.refresh).toBe('r2');
  });

  // A07 | Refresh rechazado | No aplica | La sesión se elimina (la app vuelve al login) y el error indica sesión vencida
  it('cierra la sesión si el refresh falla', async () => {
    sesion('Consulta');
    backend({ 'get obras/obras/': [401, {}] });
    vi.spyOn(axios, 'post').mockRejectedValue(errorHttp(401));
    await expect(apiClient.get('obras/obras/')).rejects.toThrow(/sesión ha vencido/);
    expect(useAuthStore.getState().session).toBeNull();
  });

  // A07 | Caída temporal durante el refresh | No aplica | Un 503 no cierra la sesión; un 401 del login no intenta refrescar
  it('conserva la sesión ante errores transitorios', async () => {
    sesion('Consulta');
    backend({ 'get obras/obras/': [401, {}], 'post core/auth/login/': [401, {}] });
    const post = vi.spyOn(axios, 'post').mockRejectedValue(errorHttp(503));
    await expect(apiClient.get('obras/obras/')).rejects.toBeTruthy();
    expect(useAuthStore.getState().session).not.toBeNull();
    post.mockClear();
    await expect(apiClient.post('core/auth/login/', {})).rejects.toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
});
