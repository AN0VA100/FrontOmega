import React, { useCallback, useEffect, useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { usePermisos } from '../../hooks/usePermisos';
import { apiClient } from '../../services/apiClient';
import Mensajes from '../Mensajes';

/** Bandeja en oficina de las solicitudes de presupuesto enviadas desde terreno. */
export default function SolicitudesTerreno({ obraId }) {
  const { puede } = usePermisos();
  const [filas, setFilas] = useState([]);
  const accion = useAccion();

  const cargar = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`obras/${encodeURIComponent(obraId)}/solicitudes-presupuesto/`);
      setFilas(Array.isArray(data) ? data : data.results || []);
    } catch {
      setFilas([]);
    }
  }, [obraId]);
  useEffect(() => { cargar(); }, [cargar]);

  if (!filas.length) return null;
  const marcar = (id, estado) => accion.ejecutar(async () => {
    await apiClient.patch(`obras/solicitudes-presupuesto/${id}/`, { estado });
    await cargar();
  }, 'Solicitud actualizada.');

  return (
    <div className="card">
      <h3>Solicitudes de presupuesto desde terreno</h3>
      <Mensajes error={accion.error} ok={accion.ok} />
      <ul>
        {filas.map((s) => (
          <li key={s.id}>
            <strong>{s.estado}</strong> · {s.descripcion}{' '}
            {s.estado === 'PENDIENTE' && puede('solicitudes.gestionar') && (
              <>
                <button type="button" className="btn tiny subtle" disabled={accion.ocupado} onClick={() => marcar(s.id, 'ATENDIDA')}>Marcar atendida</button>{' '}
                <button type="button" className="btn tiny ghost" disabled={accion.ocupado} onClick={() => marcar(s.id, 'DESCARTADA')}>Descartar</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
