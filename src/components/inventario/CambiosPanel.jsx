import React, { useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { crearCambio } from '../../services/inventarioAvanzadoApi';
import { limpiarTexto, parseDecimal, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';
import SelectorEgreso from './SelectorEgreso';

export default function CambiosPanel({ articulos, movimientos, onCambio }) {
  const [egreso, setEgreso] = useState(null);
  const [datos, setDatos] = useState({ cantidad: '', nuevo: '', cantidadNueva: '', motivo: '' });
  const accion = useAccion();
  const fijar = (campo) => (valor) => { setDatos((d) => ({ ...d, [campo]: valor })); accion.reiniciarUuid(); };

  function enviar(event) {
    event.preventDefault();
    const cantidad = parseDecimal(datos.cantidad);
    const cantidadNueva = parseDecimal(datos.cantidadNueva);
    const motivo = limpiarTexto(datos.motivo, 500);
    if (!egreso || !datos.nuevo) return accion.setError('Selecciona el egreso original y el artículo que se entrega.');
    if (cantidad === null || cantidad > egreso.pendiente) return accion.setError(`La cantidad devuelta no puede superar ${egreso.pendiente}.`);
    if (cantidadNueva === null) return accion.setError('La cantidad entregada debe ser mayor a 0.');
    if (motivo.length < 5) return accion.setError('Indica un motivo de al menos 5 caracteres.');
    accion.ejecutar(async () => {
      await crearCambio({
        client_uuid: accion.uuid(), id_movimiento_original: egreso.id, id_articulo_nuevo: Number(datos.nuevo),
        cantidad: cantidad.toFixed(2), cantidad_nueva: cantidadNueva.toFixed(2), motivo,
      });
      setEgreso(null);
      setDatos({ cantidad: '', nuevo: '', cantidadNueva: '', motivo: '' });
      await onCambio();
    }, 'Cambio registrado: entrada y salida en una sola operación.');
  }

  return (
    <div className="card">
      <h3>Cambio de material</h3>
      <p className="helper">La obra se toma del egreso original.</p>
      <form onSubmit={enviar}>
        <div className="form-grid">
          <SelectorEgreso movimientos={movimientos} articulos={articulos} value={egreso}
            onChange={(e) => { setEgreso(e); accion.reiniciarUuid(); }} />
          <div className="form-field">
            <label htmlFor="cam-cantidad">Cantidad devuelta</label>
            <input {...propsDecimal({ onValor: fijar('cantidad') })} id="cam-cantidad" className="form-control" value={datos.cantidad} />
          </div>
          <div className="form-field">
            <label htmlFor="cam-nuevo">Artículo entregado</label>
            <select id="cam-nuevo" className="form-control" value={datos.nuevo} onChange={(e) => fijar('nuevo')(e.target.value)}>
              <option value="">Selecciona un artículo</option>
              {articulos.map((a) => <option key={a.id} value={a.id}>{a.codigo_interno} - {a.nombre} ({a.stock_disponible})</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="cam-cantidad-nueva">Cantidad entregada</label>
            <input {...propsDecimal({ onValor: fijar('cantidadNueva') })} id="cam-cantidad-nueva" className="form-control" value={datos.cantidadNueva} />
          </div>
          <div className="form-field full">
            <label htmlFor="cam-motivo">Motivo</label>
            <input id="cam-motivo" className="form-control" maxLength={500} value={datos.motivo} onChange={(e) => fijar('motivo')(e.target.value)} />
          </div>
        </div>
        <Mensajes error={accion.error} ok={accion.ok} />
        <button className="btn primary" disabled={accion.ocupado}>Registrar cambio</button>
      </form>
    </div>
  );
}
