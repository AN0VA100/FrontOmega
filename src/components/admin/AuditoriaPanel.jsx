import React, { useCallback, useEffect, useState } from 'react';
import { getAuditoria } from '../../services/permisosApi';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import { limpiarTexto } from '../../utils/sanitize';
import Mensajes from '../Mensajes';

const POR_PAGINA = 50;
const OPERACIONES = ['INSERT', 'UPDATE', 'REVERSA', 'DELETE', 'ACCESO'];
const VACIO = { tabla: '', operacion: '', usuario: '', desde: '', hasta: '' };

const texto = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—'));

function Valor({ datos }) {
  if (datos === null || datos === undefined) return '—';
  if (typeof datos !== 'object') return texto(datos);
  return (
    <dl style={{ margin: 0 }}>
      {Object.entries(datos).map(([campo, v]) => (
        <div key={campo}><dt style={{ display: 'inline', fontWeight: 700 }}>{campo}: </dt><dd style={{ display: 'inline', margin: 0 }}>{texto(v)}</dd></div>
      ))}
    </dl>
  );
}

export default function AuditoriaPanel({ usuarios = [] }) {
  const [filtros, setFiltros] = useState(VACIO);
  const [consulta, setConsulta] = useState({ filtros: VACIO, offset: 0 });
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const fijar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }));

  const cargar = useCallback(async () => {
    setError('');
    setDatos(null);
    const params = { limit: POR_PAGINA, offset: consulta.offset };
    for (const [clave, valor] of Object.entries(consulta.filtros)) if (valor) params[clave] = valor;
    try {
      const d = await getAuditoria(params);
      setDatos({ count: d.count ?? d.length, filas: d.results ?? d });
    } catch (err) {
      setError(mensajeErrorHttp(err));
    }
  }, [consulta]);
  useEffect(() => { cargar(); }, [cargar]);

  function filtrar(event) {
    event.preventDefault();
    if (filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) return setError('La fecha "desde" no puede ser posterior a "hasta".');
    setConsulta({ filtros: { ...filtros, tabla: limpiarTexto(filtros.tabla, 100) }, offset: 0 });
  }
  const mover = (delta) => setConsulta((c) => ({ ...c, offset: Math.max(0, c.offset + delta) }));

  return (
    <div className="card">
      <h3>Bitácora de auditoría (inmutable)</h3>
      <form onSubmit={filtrar}>
        <div className="form-grid">
          <div className="form-field"><label htmlFor="aud-tabla">Tabla afectada</label><input id="aud-tabla" className="form-control" maxLength={100} value={filtros.tabla} onChange={fijar('tabla')} /></div>
          <div className="form-field">
            <label htmlFor="aud-operacion">Tipo de operación</label>
            <select id="aud-operacion" className="form-control" value={filtros.operacion} onChange={fijar('operacion')}>
              <option value="">Todas</option>
              {OPERACIONES.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="aud-usuario">Usuario</label>
            <select id="aud-usuario" className="form-control" value={filtros.usuario} onChange={fijar('usuario')}>
              <option value="">Todos</option>
              {usuarios.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.username}</option>)}
            </select>
          </div>
          <div className="form-field"><label htmlFor="aud-desde">Desde</label><input id="aud-desde" type="date" className="form-control" value={filtros.desde} onChange={fijar('desde')} /></div>
          <div className="form-field"><label htmlFor="aud-hasta">Hasta</label><input id="aud-hasta" type="date" className="form-control" value={filtros.hasta} onChange={fijar('hasta')} /></div>
        </div>
        <button className="btn primary">Filtrar</button>
      </form>
      <Mensajes error={error} />
      {!datos && !error && <p className="helper">Cargando bitácora…</p>}
      {datos && (
        <>
          <p className="helper">{datos.count} registro(s).</p>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Fecha</th><th>Usuario</th><th>Operación</th><th>Tabla</th><th>Valor anterior</th><th>Valor nuevo</th></tr></thead>
              <tbody>
                {datos.filas.map((r) => (
                  <tr key={r.id_log}>
                    <td>{new Date(r.fecha_hora).toLocaleString('es-CL')}</td>
                    <td>{r.usuario_username}</td>
                    <td>{r.tipo_operacion}</td>
                    <td>{r.tabla_afectada}</td>
                    <td><Valor datos={r.valor_anterior} /></td>
                    <td><Valor datos={r.valor_nuevo} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn ghost" disabled={consulta.offset === 0} onClick={() => mover(-POR_PAGINA)}>← Anteriores</button>{' '}
          <button type="button" className="btn ghost" disabled={consulta.offset + POR_PAGINA >= datos.count} onClick={() => mover(POR_PAGINA)}>Siguientes →</button>
        </>
      )}
    </div>
  );
}
