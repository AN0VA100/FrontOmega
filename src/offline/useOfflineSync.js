import { useCallback, useEffect, useRef, useState } from 'react';
import { db, ESTADO_COLA } from './db';
import {
  encolarYIntentarSincronizar,
  procesarColaSincronizacion,
  reintentarErroresCola,
} from './syncEngine';

export function useOfflineSync({ onSyncSuccess } = {}) {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [colaItems, setColaItems] = useState([]);
  const [sincronizando, setSincronizando] = useState(false);
  const enCursoRef = useRef(false);

  const refrescarCola = useCallback(async () => {
    const todos = await db.syncQueue.orderBy('id').reverse().toArray();
    setColaItems(todos);
  }, []);

  const sincronizarAhora = useCallback(
    async (incluirErrores = false) => {
      // Ref y no estado: así el callback es estable y el efecto no se re-dispara en bucle.
      if (enCursoRef.current) return null;
      enCursoRef.current = true;
      setSincronizando(true);
      try {
        const res = incluirErrores
          ? await reintentarErroresCola()
          : await procesarColaSincronizacion();
        await refrescarCola();
        if (res?.enviados > 0) {
          onSyncSuccess?.(res);
        }
        return res;
      } finally {
        enCursoRef.current = false;
        setSincronizando(false);
      }
    },
    [refrescarCola, onSyncSuccess]
  );

  useEffect(() => {
    refrescarCola();

    const handleOnline = () => {
      setIsOnline(true);
      sincronizarAhora(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (navigator.onLine) {
      sincronizarAhora(false);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refrescarCola, sincronizarAhora]);

  const encolarOperacion = useCallback(
    async (params) => {
      const resultado = await encolarYIntentarSincronizar(params);
      await refrescarCola();
      if (resultado.sincronizado) {
        onSyncSuccess?.({ enviados: 1, pendientes: 0, errores: 0 });
      }
      return resultado;
    },
    [refrescarCola, onSyncSuccess]
  );

  const eliminarDeCola = useCallback(
    async (id) => {
      await db.syncQueue.delete(id);
      await refrescarCola();
    },
    [refrescarCola]
  );

  const pendientesCount = colaItems.filter((x) => x.estado !== ESTADO_COLA.ERROR).length;
  const erroresCount = colaItems.filter((x) => x.estado === ESTADO_COLA.ERROR).length;

  return {
    isOnline,
    colaItems,
    pendientesCount,
    erroresCount,
    sincronizando,
    sincronizarAhora,
    encolarOperacion,
    eliminarDeCola,
    refrescarCola,
  };
}