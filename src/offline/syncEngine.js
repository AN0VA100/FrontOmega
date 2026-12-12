import { apiClient } from '../services/apiClient';
import { db, ESTADO_COLA, TIPO_OPERACION } from './db';
import { useAuthStore } from '../stores/useAuthStore';
import { limpiarTexto, validarOperacionOffline } from '../utils/sanitize';
import { mensajeErrorHttp } from '../utils/httpErrors';

export function generarUUIDv4() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const usuarioActual = () => useAuthStore.getState().session?.id_usuario ?? null;

// Fallos temporales: el registro sigue PENDIENTE y se reintenta solo.
function esErrorTransitorio(error) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const status = error?.response?.status;
  return !status || status === 401 || status === 408 || status === 429 || status >= 500;
}

/**
 * Encola una operación en IndexedDB con su client_uuid v4.
 * Si hay conexión, intenta despachar inmediatamente; si no hay red,
 * queda persistida para enviarse automáticamente al reconectar.
 */
export async function encolarYIntentarSincronizar({
  tipo,
  obraId,
  resumen,
  payload,
  fotoBlob = null,
  fotoNombre = null,
}) {
  // Lanza antes de encolar si el payload nunca podría ser aceptado.
  const limpio = validarOperacionOffline(tipo, payload, fotoBlob);
  const clientUuid = payload.client_uuid || generarUUIDv4();
  const payloadConUuid = { ...limpio, client_uuid: clientUuid };

  const idRegistro = await db.syncQueue.add({
    client_uuid: clientUuid,
    tipo,
    usuario_id: usuarioActual(),
    obra_id: Number(obraId),
    resumen: limpiarTexto(resumen, 200),
    payload: payloadConUuid,
    fotoBlob,
    fotoNombre,
    estado: ESTADO_COLA.PENDIENTE,
    intentos: 0,
    ultimo_error: '',
    creado_en: new Date().toISOString(),
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    let resultado = await procesarColaSincronizacion();
    let siguePendiente = await db.syncQueue.get(idRegistro);
    // Si ya había un envío en curso, este registro quedó fuera: se procesa en otra pasada.
    if (siguePendiente && !siguePendiente.intentos) {
      resultado = await procesarColaSincronizacion();
      siguePendiente = await db.syncQueue.get(idRegistro);
    }
    if (!siguePendiente) {
      return { sincronizado: true, client_uuid: clientUuid, resultado };
    }
    if (siguePendiente.estado === ESTADO_COLA.ERROR) {
      // Rechazo inmediato: el formulario sigue abierto, no dejamos el registro atascado.
      await db.syncQueue.delete(idRegistro);
      throw new Error(siguePendiente.ultimo_error || 'El servidor rechazó el registro.');
    }
  }

  return { sincronizado: false, client_uuid: clientUuid };
}

let sincronizacionEnCurso = null;

/**
 * Procesa en orden FIFO todas las operaciones pendientes en IndexedDB.
 */
export async function procesarColaSincronizacion() {
  if (sincronizacionEnCurso) return sincronizacionEnCurso;

  sincronizacionEnCurso = (async () => {
    const resumen = { enviados: 0, pendientes: 0, errores: 0 };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      resumen.pendientes = await db.syncQueue.where('estado').equals(ESTADO_COLA.PENDIENTE).count();
      return resumen;
    }

    const pendientes = await db.syncQueue
      .where('estado')
      .anyOf([ESTADO_COLA.PENDIENTE, ESTADO_COLA.SINCRONIZANDO])
      .sortBy('id');

    for (const item of pendientes) {
      // En un dispositivo compartido, nadie envía los registros de otro usuario.
      if (item.usuario_id != null && item.usuario_id !== usuarioActual()) {
        resumen.pendientes += 1;
        continue;
      }
      try {
        await db.syncQueue.update(item.id, {
          estado: ESTADO_COLA.SINCRONIZANDO,
          intentos: (item.intentos || 0) + 1,
        });

        if (item.tipo === TIPO_OPERACION.EGRESO_MATERIAL) {
          await apiClient.post('logistica/cardex/', item.payload);
        } else if (item.tipo === TIPO_OPERACION.HORAS_TRABAJADAS) {
          // El UUID del registro se reenvía idéntico en cada reintento (idempotencia).
          // eslint-disable-next-line no-unused-vars
          const { costo_hora: _tarifaObsoleta, ...payloadHoras } = item.payload;
          await apiClient.post('obras/horas-trabajadas/', { ...payloadHoras, client_uuid: item.client_uuid });
        } else if (item.tipo === TIPO_OPERACION.SOLICITUD_PRESUPUESTO) {
          const { id_obra: idObra, ...solicitud } = item.payload;
          await apiClient.post(`obras/${idObra}/solicitudes-presupuesto/`, solicitud);
        } else if (item.tipo === TIPO_OPERACION.HOJA_SERVICIO) {
          let rutaFotografia = item.payload.ruta_fotografia || null;

          if (item.fotoBlob && !rutaFotografia) {
            const formData = new FormData();
            formData.append('foto', item.fotoBlob, item.fotoNombre || `evidencia-${item.client_uuid}.jpg`);
            const uploadResp = await apiClient.post('obras/hojas-servicio/evidencia/', formData, {
              timeout: 45000,
            });
            rutaFotografia = uploadResp.data?.url || null;
            // Se persiste para no volver a subir la foto si falla el paso siguiente.
            await db.syncQueue.update(item.id, {
              payload: { ...item.payload, ruta_fotografia: rutaFotografia },
            });
          }

          const bodyHoja = {
            ...item.payload,
            ruta_fotografia: rutaFotografia,
          };

          await apiClient.post('obras/hojas-servicio/', bodyHoja);
        }

        // Eliminamos de la cola una vez confirmado (201 Created o 200 OK idempotente)
        await db.syncQueue.delete(item.id);
        resumen.enviados += 1;
      } catch (err) {
        if (esErrorTransitorio(err)) {
          await db.syncQueue.update(item.id, {
            estado: ESTADO_COLA.PENDIENTE,
            ultimo_error: `${mensajeErrorHttp(err)} Se reintentará automáticamente.`,
          });
          resumen.pendientes += 1;
          // Un 500 aislado no debe frenar al resto de la cola.
          if (err?.response?.status !== 500) break;
        } else {
          await db.syncQueue.update(item.id, {
            estado: ESTADO_COLA.ERROR,
            ultimo_error: mensajeErrorHttp(err, 'El servidor rechazó el registro.'),
          });
          resumen.errores += 1;
        }
      }
    }

    return resumen;
  })().finally(() => {
    sincronizacionEnCurso = null;
  });

  return sincronizacionEnCurso;
}

export async function reintentarErroresCola() {
  const conError = await db.syncQueue.where('estado').equals(ESTADO_COLA.ERROR).toArray();
  for (const item of conError) {
    await db.syncQueue.update(item.id, { estado: ESTADO_COLA.PENDIENTE, ultimo_error: '' });
  }
  return procesarColaSincronizacion();
}

export async function guardarCatalogosOffline({ obras, articulos }) {
  if (Array.isArray(obras)) {
    await db.obrasCache.clear();
    await db.obrasCache.bulkPut(obras);
  }
  if (Array.isArray(articulos)) {
    await db.articulosCache.clear();
    await db.articulosCache.bulkPut(articulos);
  }
}

export async function leerCatalogosOffline() {
  const [obras, articulos] = await Promise.all([
    db.obrasCache.toArray(),
    db.articulosCache.toArray(),
  ]);
  return { obras, articulos };
}