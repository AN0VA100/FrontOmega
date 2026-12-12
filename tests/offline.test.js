import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/offline/db';
import {
  encolarYIntentarSincronizar, generarUUIDv4, guardarCatalogosOffline, leerCatalogosOffline,
  procesarColaSincronizacion, reintentarErroresCola,
} from '../src/offline/syncEngine';
import { useOfflineSync } from '../src/offline/useOfflineSync';
import { backend, enLinea, sesion } from './helpers';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const firma = 'data:image/png;base64,AAAA';
const egreso = () => ({ tipo: 'EGRESO_MATERIAL', obraId: 1, resumen: 'Egreso', payload: { id_obra: 1, id_articulo: 2, cantidad: '1', precio_unitario: 0 } });
const horas = () => ({ tipo: 'HORAS_TRABAJADAS', obraId: 1, resumen: 'Horas', payload: { id_obra: 1, id_tecnico: 7, cantidad_horas: '2' } });
const hoja = () => ({ tipo: 'HOJA_SERVICIO', obraId: 1, resumen: 'Hoja', payload: { id_obra: 1, firma_canvas_base64: firma }, fotoBlob: new Blob(['jpg'], { type: 'image/jpeg' }), fotoNombre: 'f.jpg' });
const OK = {
  'post logistica/cardex/': [201, {}], 'post obras/horas-trabajadas/': [201, {}],
  'post obras/hojas-servicio/evidencia/': [201, { url: 'https://api.cl/media/x.jpg' }], 'post obras/hojas-servicio/': [201, {}],
};

beforeEach(async () => {
  await db.syncQueue.clear();
  sesion('Técnico');
});

describe('cola offline', () => {
  // A04 | E2E offline: tres operaciones sin red y sincronización al reconectar | Se guardan en IndexedDB con UUID v4 y luego se envían en orden FIFO con la foto antes de la hoja | Sin red no se hace ninguna petición
  it('encola sin red y sincroniza al volver la señal', async () => {
    const api = backend(OK);
    enLinea(false);
    for (const op of [egreso(), horas(), hoja()]) expect((await encolarYIntentarSincronizar(op)).sincronizado).toBe(false);
    const cola = await db.syncQueue.orderBy('id').toArray();
    expect(cola.map((c) => [c.tipo, c.estado])).toEqual([['EGRESO_MATERIAL', 'PENDIENTE'], ['HORAS_TRABAJADAS', 'PENDIENTE'], ['HOJA_SERVICIO', 'PENDIENTE']]);
    cola.forEach((c) => expect(c.client_uuid).toMatch(UUID_V4));
    expect((await procesarColaSincronizacion()).pendientes).toBe(3);
    expect(api.llamadas).toHaveLength(0);
    enLinea(true);
    expect((await procesarColaSincronizacion()).enviados).toBe(3);
    expect(api.llamadas.map((l) => l.url)).toEqual(['logistica/cardex/', 'obras/horas-trabajadas/', 'obras/hojas-servicio/evidencia/', 'obras/hojas-servicio/']);
    expect(api.llamadas.map((l) => l.cuerpo?.client_uuid).filter(Boolean)).toEqual(cola.map((c) => c.client_uuid));
    expect(api.llamadas[3].cuerpo.ruta_fotografia).toBe('https://api.cl/media/x.jpg');
    expect(await db.syncQueue.count()).toBe(0);
  });

  // A04 | Reintentos sin duplicados | El reintento usa el mismo client_uuid y la foto ya subida | Un 503 deja el registro PENDIENTE y la foto no se sube dos veces
  it('reintenta con el mismo UUID sin volver a subir la foto', async () => {
    let intentos = 0;
    const api = backend({ ...OK, 'post obras/hojas-servicio/': () => (++intentos === 1 ? [503, {}] : [200, {}]) });
    enLinea(true);
    const r = await encolarYIntentarSincronizar(hoja());
    expect(r.sincronizado).toBe(false);
    expect((await db.syncQueue.toArray())[0].estado).toBe('PENDIENTE');
    await procesarColaSincronizacion();
    const envios = api.de('post', 'obras/hojas-servicio/');
    expect(envios.map((l) => l.cuerpo.client_uuid)).toEqual([r.client_uuid, r.client_uuid]);
    expect(api.de('post', 'obras/hojas-servicio/evidencia/')).toHaveLength(1);
    expect(await db.syncQueue.count()).toBe(0);
  });

  // A04 | Rechazo definitivo del servidor | Con red se informa al formulario de inmediato | Un 400 no deja basura en la cola y un payload inválido ni siquiera se encola
  it('no deja atascados los rechazos inmediatos', async () => {
    backend({ 'post logistica/cardex/': [400, { cantidad: ['Stock insuficiente.'] }] });
    enLinea(true);
    await expect(encolarYIntentarSincronizar(egreso())).rejects.toThrow(/Stock insuficiente/);
    await expect(encolarYIntentarSincronizar({ ...horas(), payload: { id_obra: 1 } })).rejects.toThrow();
    expect(await db.syncQueue.count()).toBe(0);
  });

  // A04 | Errores permanentes de registros ya encolados | Forzar envío los reintenta | Un 403 pasa a ERROR y no bloquea al resto
  it('marca ERROR y permite reintentar', async () => {
    let permitido = false;
    backend({ ...OK, 'post logistica/cardex/': () => (permitido ? [201, {}] : [403, {}]) });
    enLinea(false);
    await encolarYIntentarSincronizar(egreso());
    await encolarYIntentarSincronizar(horas());
    enLinea(true);
    expect(await procesarColaSincronizacion()).toEqual({ enviados: 1, pendientes: 0, errores: 1 });
    expect((await db.syncQueue.toArray())[0].estado).toBe('ERROR');
    permitido = true;
    expect((await reintentarErroresCola()).enviados).toBe(1);
  });

  // A01 | Dispositivo compartido entre usuarios | El dueño envía sus registros al volver a iniciar sesión | Otro usuario no los envía con su propio token
  it('no envía registros de otro usuario', async () => {
    const api = backend(OK);
    enLinea(false);
    await encolarYIntentarSincronizar(egreso());
    enLinea(true);
    sesion('Técnico', { id_usuario: 99 });
    expect((await procesarColaSincronizacion()).enviados).toBe(0);
    expect(api.llamadas).toHaveLength(0);
    sesion('Técnico');
    expect((await procesarColaSincronizacion()).enviados).toBe(1);
  });

  // A04 | Operación agregada mientras otra se envía | La segunda también sale de inmediato | No se informa "sin conexión" estando en línea
  it('procesa lo encolado durante un envío en curso', async () => {
    let liberar;
    const espera = new Promise((r) => { liberar = r; });
    backend({ ...OK, 'post logistica/cardex/': async () => { await espera; return [201, {}]; } });
    enLinea(true);
    const primera = encolarYIntentarSincronizar(egreso());
    await new Promise((r) => setTimeout(r, 30));
    const segunda = encolarYIntentarSincronizar(horas());
    await new Promise((r) => setTimeout(r, 30));
    liberar();
    expect((await primera).sincronizado).toBe(true);
    expect((await segunda).sincronizado).toBe(true);
  });

  // A08 | UUID v4 y catálogos locales | randomUUID y el respaldo generan v4; los catálogos se guardan y leen | Un catálogo que no es lista no borra la caché
  it('genera UUID y cachea catálogos', async () => {
    expect(generarUUIDv4()).toMatch(UUID_V4);
    const original = crypto.randomUUID;
    crypto.randomUUID = undefined;
    expect(generarUUIDv4()).toMatch(UUID_V4);
    crypto.randomUUID = original;
    await guardarCatalogosOffline({ obras: [{ id: 1 }], articulos: [{ id: 2 }] });
    await guardarCatalogosOffline({ obras: null });
    expect(await leerCatalogosOffline()).toEqual({ obras: [{ id: 1 }], articulos: [{ id: 2 }] });
  });

  // A04 | Hook useOfflineSync | El evento online dispara el envío y avisa éxito | El evento offline marca el estado; se puede descartar un registro
  it('reacciona a la conectividad', async () => {
    backend(OK);
    enLinea(false);
    const exitos = [];
    const onSyncSuccess = (r) => exitos.push(r);
    const { result } = renderHook(() => useOfflineSync({ onSyncSuccess }));
    await act(() => result.current.encolarOperacion(egreso()));
    await waitFor(() => expect(result.current.pendientesCount).toBe(1));
    enLinea(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(result.current.pendientesCount).toBe(0));
    expect(exitos[0].enviados).toBe(1);
    enLinea(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(result.current.isOnline).toBe(false);
    await act(() => result.current.encolarOperacion(horas()));
    await act(() => result.current.eliminarDeCola(result.current.colaItems[0].id));
    expect(result.current.colaItems).toHaveLength(0);
  });
});
