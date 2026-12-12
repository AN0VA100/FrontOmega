import React, { useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { createMovimiento } from '../../services/logisticaApi';
import { limpiarTexto, parseDecimal, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';
import SelectorEgreso from './SelectorEgreso';

export default function DevolucionesPanel({ articulos, movimientos, onCambio }) {
  const [egreso, setEgreso] = useState(null);
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('');
  const accion = useAccion();

  function enviar(event) {
    event.preventDefault();
    const q = parseDecimal(cantidad);
    const texto = limpiarTexto(motivo, 500);
    if (!egreso) return accion.setError('Selecciona el egreso que se devuelve.');
    if (q === null || q > egreso.pendiente) return accion.setError(`La cantidad debe ser mayor a 0 y no superar ${egreso.pendiente}.`);
    if (texto.length < 5) return accion.setError('Indica un motivo de al menos 5 caracteres.');
    accion.ejecutar(async () => {
      await createMovimiento({
        client_uuid: accion.uuid(), id_articulo: egreso.id_articulo, tipo_movimiento: 'Devolucion',
        cantidad: q.toFixed(2), id_movimiento_original: egreso.id, motivo: texto,
      });
      setEgreso(null); setCantidad(''); setMotivo('');
      await onCambio();
    }, 'Devolución registrada en el Cardex.');
  }

  return (
    <div className="card">
      <h3>Devolución vinculada a un egreso</h3>
      <form onSubmit={enviar}>
        <div className="form-grid">
          <SelectorEgreso movimientos={movimientos} articulos={articulos} value={egreso}
            onChange={(e) => { setEgreso(e); accion.reiniciarUuid(); }} />
          <div className="form-field">
            <label htmlFor="dev-cantidad">Cantidad a devolver</label>
            <input {...propsDecimal({ onValor: (v) => { setCantidad(v); accion.reiniciarUuid(); } })}
              id="dev-cantidad" className="form-control" value={cantidad} />
          </div>
          <div className="form-field full">
            <label htmlFor="dev-motivo">Motivo</label>
            <input id="dev-motivo" className="form-control" maxLength={500} value={motivo}
              onChange={(e) => { setMotivo(e.target.value); accion.reiniciarUuid(); }} />
          </div>
        </div>
        <Mensajes error={accion.error} ok={accion.ok} />
        <button className="btn primary" disabled={accion.ocupado}>Registrar devolución</button>
      </form>
    </div>
  );
}
