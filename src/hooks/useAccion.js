import { useCallback, useRef, useState } from 'react';
import { generarUUIDv4 } from '../offline/syncEngine';
import { mensajeErrorHttp } from '../utils/httpErrors';

/** Envío con estado, mensajes y un client_uuid estable hasta que la operación tenga éxito. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const uuidRef = useRef(null);
  const enCurso = useRef(false);

  const uuid = useCallback(() => (uuidRef.current ||= generarUUIDv4()), []);
  const reiniciarUuid = useCallback(() => { uuidRef.current = null; }, []);
  const ejecutar = useCallback(async (tarea, mensaje = '') => {
    if (enCurso.current) return false;
    enCurso.current = true;
    setOcupado(true);
    setError('');
    setOk('');
    try {
      await tarea();
      uuidRef.current = null;
      setOk(mensaje);
      return true;
    } catch (err) {
      setError(mensajeErrorHttp(err));
      return false;
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }, []);

  return { ocupado, error, ok, setError, setOk, uuid, reiniciarUuid, ejecutar };
}
