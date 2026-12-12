import React, { useCallback, useEffect, useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { crearConteo, exportarConteos, getConteos } from '../../services/inventarioAvanzadoApi';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import { parseDecimal, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';

const lista = (d) => (Array.isArray(d) ? d : d?.results || []);
export const diferencia = (fisico, sistema) => ((Math.round(fisico * 100) - Math.round(Number(sistema) * 100)) / 100).toFixed(2);

export default function ConteoPanel({ articulos, puedeRegistrar, puedeExportar, onCambio }) {
  const [fisicos, setFisicos] = useState({});
  const [filtro, setFiltro] = useState('');
  const [historial, setHistorial] = useState([]);
  const accion = useAccion();

  const cargar = useCallback(async () => {
    try {
      setHistorial(lista(await getConteos()));
    } catch (err) {
      accion.setError(mensajeErrorHttp(err));
    }
  }, [accion.setError]);
  useEffect(() => { cargar(); }, [cargar]);

  function registrar(articulo) {
    const fisico = parseDecimal(fisicos[articulo.id], { min: 0 });
    if (fisico === null) return accion.setError('Ingresa la cantidad contada (0 o más, máximo 2 decimales).');
    accion.ejecutar(async () => {
      await crearConteo({ id_articulo: articulo.id, stock_fisico: fisico.toFixed(2) });
      setFisicos((f) => ({ ...f, [articulo.id]: '' }));
      await Promise.all([cargar(), onCambio?.()]);
    }, `Conteo de ${articulo.nombre} registrado. El stock no se modifica.`);
  }

  function exportar(formato) {
    accion.ejecutar(async () => {
      const blob = await exportarConteos(formato);
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = formato === 'excel' ? 'Cuadratura.xlsx' : 'Cuadratura.pdf';
      enlace.click();
      URL.revokeObjectURL(url);
    });
  }

  const visibles = articulos.filter((a) => `${a.codigo_interno} ${a.nombre}`.toLowerCase().includes(filtro.toLowerCase()));

  return (
    <>
      <div className="card">
        <h3>Conteo físico de inventario</h3>
        <input className="form-control search" type="search" aria-label="Filtrar artículos a contar" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        <Mensajes error={accion.error} ok={accion.ok} />
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Artículo</th><th>Stock sistema</th><th>Conteo real</th><th>Diferencia</th><th /></tr></thead>
            <tbody>
              {visibles.map((a) => {
                const fisico = parseDecimal(fisicos[a.id], { min: 0 });
                return (
                  <tr key={a.id}>
                    <td>{a.codigo_interno} - {a.nombre}</td>
                    <td>{a.stock_disponible}</td>
                    <td>
                      <input {...propsDecimal({ onValor: (v) => setFisicos((f) => ({ ...f, [a.id]: v })) })} min={0}
                        className="form-control" aria-label={`Conteo real de ${a.nombre}`} disabled={!puedeRegistrar}
                        value={fisicos[a.id] || ''} />
                    </td>
                    <td>{fisico === null ? '—' : diferencia(fisico, a.stock_disponible)}</td>
                    <td>
                      {puedeRegistrar && (
                        <button type="button" className="btn tiny primary" disabled={accion.ocupado} onClick={() => registrar(a)}>Registrar conteo</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="page-heading">
          <h3>Conteos registrados</h3>
          {puedeExportar && (
            <div>
              <button type="button" className="btn ghost" disabled={accion.ocupado} onClick={() => exportar('excel')}>Exportar Excel</button>{' '}
              <button type="button" className="btn ghost" disabled={accion.ocupado} onClick={() => exportar('pdf')}>Exportar PDF</button>
            </div>
          )}
        </div>
        {historial.length === 0 ? <p>Sin conteos.</p> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Fecha</th><th>Artículo</th><th>Sistema</th><th>Físico</th><th>Diferencia</th></tr></thead>
              <tbody>
                {historial.map((h) => (
                  <tr key={h.id}>
                    <td>{new Date(h.fecha).toLocaleString('es-CL')}</td>
                    <td>{h.articulo_nombre}</td>
                    <td>{h.stock_sistema}</td>
                    <td>{h.stock_fisico}</td>
                    <td>{h.diferencia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
