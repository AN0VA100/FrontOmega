import React from 'react';
import { abrirComprobanteRuta } from '../../services/comprobantesObraApi';
import './comprobante-acciones.css';

export default function ComprobanteAcciones({ gasto, onError }) {
  const ruta = String(gasto?.ruta_comprobante || '').trim();

  if (!ruta) {
    return <span className="comp-muted">Sin comprobante</span>;
  }

  if (/^https?:\/\//i.test(ruta)) {
    return (
      <button
        className="comp-action"
        type="button"
        onClick={() => {
          try {
            abrirComprobanteRuta(ruta);
          } catch (e) {
            onError?.(e.message || 'No fue posible abrir el comprobante.');
          }
        }}
      >
        Ver comprobante
      </button>
    );
  }

  return <span className="comp-muted" title={ruta}>{ruta}</span>;
}