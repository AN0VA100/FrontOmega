import React, { useEffect, useState } from 'react';
import { TIPO_OPERACION } from '../../offline/db';
import { generarUUIDv4 } from '../../offline/syncEngine';
import { apiClient } from '../../services/apiClient';
import { limpiarMultilinea } from '../../utils/sanitize';

export default function SolicitudPresupuestoMovil({ obra, isOnline, encolarOperacion, onVolver, onExito }) {
  const [descripcion, setDescripcion] = useState('');
  const [anteriores, setAnteriores] = useState([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setAnteriores([]);
    if (isOnline) {
      apiClient.get(`obras/${obra.id}/solicitudes-presupuesto/`)
        .then(({ data }) => vigente && setAnteriores(Array.isArray(data) ? data : data.results || []))
        .catch(() => {});
    }
    return () => { vigente = false; };
  }, [obra.id, isOnline]);

  async function enviar(event) {
    event.preventDefault();
    if (guardando) return;
    const texto = limpiarMultilinea(descripcion, 2000);
    if (texto.length < 15) return setError('Describe el trabajo con al menos 15 caracteres.');
    setError('');
    setGuardando(true);
    try {
      const res = await encolarOperacion({
        tipo: TIPO_OPERACION.SOLICITUD_PRESUPUESTO,
        obraId: obra.id,
        resumen: `Solicitud de presupuesto · ${obra.label || `Obra #${obra.id}`}`,
        payload: { id_obra: Number(obra.id), descripcion: texto, client_uuid: generarUUIDv4() },
      });
      onExito(res.sincronizado
        ? 'Solicitud de presupuesto enviada a oficina.'
        : 'Sin conexión: la solicitud quedó guardada y se enviará al recuperar señal.');
    } catch (err) {
      setError(err.message || 'No se pudo enviar la solicitud.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mob-card">
      <button type="button" className="mob-btn-secondary" onClick={onVolver}>← Volver</button>
      <h2 className="mob-title">Solicitar Presupuesto</h2>
      <p className="mob-subtitle"><strong>{obra.label}</strong> · {obra.cliente}</p>
      {error && <div className="mob-alert error" role="alert">{error}</div>}
      <form onSubmit={enviar}>
        <div className="mob-field">
          <label className="mob-label" htmlFor="mob-solicitud">Trabajo adicional detectado *</label>
          <textarea id="mob-solicitud" className="mob-textarea" maxLength={2000} rows={5} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </div>
        <button type="submit" className="mob-btn-submit verde" disabled={guardando}>
          {guardando ? 'Enviando…' : isOnline ? '✓ Enviar solicitud' : '💾 Guardar solicitud offline'}
        </button>
      </form>
      {anteriores.length > 0 && (
        <ul>{anteriores.map((s) => <li key={s.id}><strong>{s.estado}</strong> · {s.descripcion}</li>)}</ul>
      )}
    </div>
  );
}
