import React, { useState } from 'react';
import { money } from '../../data';
import { useAccion } from '../../hooks/useAccion';
import { actualizarMargen, buscarArticulos } from '../../services/inventarioAvanzadoApi';
import { limpiarTexto, parseDecimal, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';
import PreciosCompra from './PreciosCompra';

export default function BuscadorArticulos({ puedeEditarMargen, onCambio }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState(null);
  const [margenes, setMargenes] = useState({});
  const accion = useAccion();

  function buscar(event) {
    event.preventDefault();
    const consulta = limpiarTexto(texto, 100);
    if (!consulta) return accion.setError('Escribe un código, nombre, categoría o ubicación.');
    accion.ejecutar(async () => {
      const d = await buscarArticulos(consulta);
      setResultados(Array.isArray(d) ? d : d.results || []);
    });
  }

  function guardarMargen(articulo) {
    const margen = parseDecimal(margenes[articulo.id] ?? articulo.margen_porcentaje, { min: 0, max: 9999.99 });
    if (margen === null) return accion.setError('El margen debe ser un número mayor o igual a 0.');
    accion.ejecutar(async () => {
      await actualizarMargen(articulo.id, margen.toFixed(2));
      onCambio?.();
    }, `Margen de ${articulo.nombre} actualizado.`);
  }

  return (
    <div className="card">
      <h3>Búsqueda de artículos y precios de compra</h3>
      <form onSubmit={buscar} className="toolbar">
        <input className="form-control search" type="search" aria-label="Buscar artículo" maxLength={100}
          value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="btn primary" disabled={accion.ocupado}>Buscar</button>
      </form>
      <Mensajes error={accion.error} ok={accion.ok} />
      {resultados?.length === 0 && <p>Sin resultados.</p>}
      {resultados?.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Artículo</th><th>Stock</th><th>Precio lista</th><th>Margen %</th><th>Compras</th></tr></thead>
            <tbody>
              {resultados.map((a) => (
                <tr key={a.id}>
                  <td>{a.codigo_interno}</td>
                  <td>{a.nombre}</td>
                  <td>{a.stock_disponible}</td>
                  <td>{money(a.precio_lista_vigente)}</td>
                  <td>
                    {puedeEditarMargen ? (
                      <>
                        <input {...propsDecimal({ max: 9999.99, onValor: (v) => setMargenes((m) => ({ ...m, [a.id]: v })) })}
                          min={0} className="form-control" aria-label={`Margen de ${a.nombre}`}
                          defaultValue={a.margen_porcentaje} />
                        <button type="button" className="btn tiny subtle" disabled={accion.ocupado}
                          onClick={() => guardarMargen(a)}>Guardar margen</button>
                      </>
                    ) : (a.margen_porcentaje ?? '—')}
                  </td>
                  <td><PreciosCompra articuloId={a.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
