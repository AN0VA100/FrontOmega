import React, { useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { createMovimiento } from '../../services/logisticaApi';
import { limpiarTexto, parseDecimal, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';

const VACIO = { articulo: '', cantidad: '', area: '', responsable: '', motivo: '' };

export default function UsoInternoPanel({ articulos, onCambio }) {
  const [datos, setDatos] = useState(VACIO);
  const accion = useAccion();
  const fijar = (campo) => (valor) => { setDatos((d) => ({ ...d, [campo]: valor })); accion.reiniciarUuid(); };
  const campo = (nombre, etiqueta, max) => (
    <div className="form-field">
      <label htmlFor={`uso-${nombre}`}>{etiqueta}</label>
      <input id={`uso-${nombre}`} className="form-control" maxLength={max} value={datos[nombre]} onChange={(e) => fijar(nombre)(e.target.value)} />
    </div>
  );

  function enviar(event) {
    event.preventDefault();
    const articulo = articulos.find((a) => String(a.id) === datos.articulo);
    const cantidad = parseDecimal(datos.cantidad);
    const area = limpiarTexto(datos.area, 100);
    const responsable = limpiarTexto(datos.responsable, 150);
    const motivo = limpiarTexto(datos.motivo, 500);
    if (!articulo || cantidad === null) return accion.setError('Selecciona un artículo y una cantidad mayor a 0.');
    if (cantidad > Number(articulo.stock_disponible)) return accion.setError(`Stock insuficiente. Disponible: ${articulo.stock_disponible}.`);
    if (!area || !responsable || motivo.length < 5) return accion.setError('Área, responsable y motivo (mínimo 5 caracteres) son obligatorios.');
    accion.ejecutar(async () => {
      await createMovimiento({
        client_uuid: accion.uuid(), id_articulo: articulo.id, tipo_movimiento: 'UsoInterno',
        cantidad: cantidad.toFixed(2), area, responsable, motivo,
      });
      setDatos(VACIO);
      await onCambio();
    }, 'Salida por uso interno registrada.');
  }

  return (
    <div className="card">
      <h3>Salida por uso interno (bodega / taller)</h3>
      <form onSubmit={enviar}>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="uso-articulo">Artículo</label>
            <select id="uso-articulo" className="form-control" value={datos.articulo} onChange={(e) => fijar('articulo')(e.target.value)}>
              <option value="">Selecciona un artículo</option>
              {articulos.map((a) => <option key={a.id} value={a.id}>{a.codigo_interno} - {a.nombre} ({a.stock_disponible})</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="uso-cantidad">Cantidad</label>
            <input {...propsDecimal({ onValor: fijar('cantidad') })} id="uso-cantidad" className="form-control" value={datos.cantidad} />
          </div>
          {campo('area', 'Área', 100)}
          {campo('responsable', 'Responsable', 150)}
          {campo('motivo', 'Motivo', 500)}
        </div>
        <Mensajes error={accion.error} ok={accion.ok} />
        <button className="btn primary" disabled={accion.ocupado}>Registrar salida</button>
      </form>
    </div>
  );
}
