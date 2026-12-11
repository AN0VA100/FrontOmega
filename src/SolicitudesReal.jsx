import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from './services/apiClient';
import SolicitudFlujo from './SolicitudFlujo';

const ESTADOS = ['Nueva', 'En revisión', 'Contactada', 'Cerrada', 'Descartada'];
const FLUJO_COMERCIAL_HABILITADO = false;

const fecha = (iso) =>
  iso ? new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const lista = (data) => (Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []);
const errorTexto = (e) => {
  if (e.response?.status === 403) return 'Tu perfil no tiene permiso para consultar o modificar solicitudes.';
  if (e.response?.status === 401) return 'Tu sesión venció. Inicia sesión nuevamente.';
  const d = e.response?.data;
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') {
    const mensajes = Object.entries(d)
      .map(([k, v]) => (k === 'non_field_errors' ? '' : `${k}: `) + (Array.isArray(v) ? v.join(', ') : String(v)))
      .filter(Boolean);
    if (mensajes.length) return mensajes.join(' · ');
  }
  return e.message || 'No fue posible conectarse al servidor.';
};

export default function SolicitudesReal() {
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [filtro, setFiltro] = useState('Todas');
  const [consulta, setConsulta] = useState('');
  const [elegidaId, setElegidaId] = useState(null);
  const [estado, setEstado] = useState('Nueva');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const { data } = await apiClient.get('obras/solicitudes/');
      setItems(lista(data));
    } catch (e) {
      setError(errorTexto(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const elegida = items.find((x) => x.id === elegidaId) || null;
  useEffect(() => {
    if (elegida) {
      setEstado(elegida.estado);
      setNota(elegida.nota_interna || '');
    }
  }, [elegidaId, elegida?.estado, elegida?.nota_interna]);

  const filtradas = useMemo(
    () =>
      items.filter((i) => {
        if (filtro !== 'Todas' && i.estado !== filtro) return false;
        const q = consulta.trim().toLowerCase();
        return (
          !q ||
          [i.id, i.nombre, i.empresa, i.tipo_servicio, i.comuna, i.email]
            .join(' ')
            .toLowerCase()
            .includes(q)
        );
      }),
    [items, filtro, consulta]
  );

  const nuevas = items.filter((i) => i.estado === 'Nueva').length;
  const pendientes = items.filter((i) => ['Nueva', 'En revisión', 'Contactada'].includes(i.estado)).length;

  async function guardar(e) {
    e.preventDefault();
    if (!elegida || guardando) return;
    if (!ESTADOS.includes(estado)) return;
    setGuardando(true);
    setError('');
    setAviso('');
    try {
      const { data } = await apiClient.patch(`obras/solicitudes/${elegida.id}/`, {
        estado,
        nota_interna: nota,
      });
      setItems((actual) => actual.map((s) => (s.id === data.id ? data : s)));
      setAviso(`Solicitud #${data.id} actualizada.`);
    } catch (err) {
      setError(errorTexto(err));
    } finally {
      setGuardando(false);
    }
  }

  const telefonoLimpio = String(elegida?.telefono || '').replace(/[^\d+]/g, '');

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ATENCIÓN A CLIENTES / DATOS REALES</div>
          <h2 className="page-title">Solicitudes recibidas</h2>
          <p className="page-description">
            Revisa los mensajes enviados desde la página pública y registra el estado de cada atención.
          </p>
        </div>
        <button className="btn ghost" type="button" disabled={cargando || guardando} onClick={cargar}>
          {cargando ? 'Consultando…' : 'Actualizar'}
        </button>
      </div>

      {error && (
        <div className="error-banner" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {aviso && (
        <div className="success-banner" role="status" style={{ marginBottom: 16 }}>
          {aviso}
        </div>
      )}

      <div className="stat-grid">
        <div className="card" style={{ padding: 22 }}>
          <div className="helper">Solicitudes registradas</div>
          <h2 style={{ fontSize: 31, margin: '8px 0' }}>{items.length}</h2>
        </div>
        <div className="card" style={{ padding: 22 }}>
          <div className="helper">Nuevas</div>
          <h2 style={{ fontSize: 31, margin: '8px 0' }}>{nuevas}</h2>
        </div>
        <div className="card" style={{ padding: 22 }}>
          <div className="helper">En seguimiento</div>
          <h2 style={{ fontSize: 31, margin: '8px 0' }}>{pendientes}</h2>
        </div>
      </div>

      <div className="card" style={{ marginTop: 20, padding: 22 }}>
        <div className="page-heading">
          <h3>Bandeja de solicitudes</h3>
          <span className="helper">{filtradas.length} visibles</span>
        </div>
        <div className="toolbar" style={{ marginBottom: 20 }}>
          <input
            className="form-control search"
            aria-label="Buscar solicitudes"
            placeholder="Buscar cliente, comuna o servicio"
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
          />
          <select
            className="form-control"
            aria-label="Filtrar por estado"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            style={{ maxWidth: 230 }}
          >
            <option>Todas</option>
            {ESTADOS.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Folio</th>
                <th>Fecha</th>
                <th>Contacto</th>
                <th>Servicio</th>
                <th>Comuna</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((s) => (
                <tr key={s.id}>
                  <td>#{s.id}</td>
                  <td>{fecha(s.fecha_creacion)}</td>
                  <td>
                    <strong>{s.nombre}</strong>
                    <br />
                    <small>{s.empresa || s.email}</small>
                  </td>
                  <td>{s.tipo_servicio}</td>
                  <td>{s.comuna}</td>
                  <td>{s.estado}</td>
                  <td>
                    <button
                      type="button"
                      className="btn ghost tiny"
                      onClick={() => {
                        setElegidaId(s.id);
                        setAviso('');
                      }}
                    >
                      Ver / Gestionar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!cargando && !filtradas.length && (
          <p className="helper">No se encontraron solicitudes para estos filtros.</p>
        )}
      </div>

      {elegida && (
        <section className="card" style={{ padding: 24, marginTop: 20 }} aria-labelledby="solicitud-detalle">
          <div className="page-heading">
            <h3 id="solicitud-detalle">
              Solicitud #{elegida.id} · {elegida.nombre}
            </h3>
            <button type="button" className="btn ghost" onClick={() => setElegidaId(null)}>
              Cerrar detalle
            </button>
          </div>
          <div className="form-grid" style={{ margin: '17px 0 20px' }}>
            <div>
              <small className="helper">Correo</small>
              <p>
                {elegida.email ? (
                  <a href={`mailto:${elegida.email}`}>{elegida.email}</a>
                ) : (
                  'No indicado'
                )}
              </p>
            </div>
            <div>
              <small className="helper">Teléfono</small>
              <p>
                {telefonoLimpio ? (
                  <a href={`tel:${telefonoLimpio}`}>{elegida.telefono}</a>
                ) : (
                  elegida.telefono || 'No indicado'
                )}
              </p>
            </div>
            <div>
              <small className="helper">Empresa</small>
              <p>{elegida.empresa || 'No indicada'}</p>
            </div>
            <div>
              <small className="helper">Comuna</small>
              <p>{elegida.comuna || 'No indicada'}</p>
            </div>
            <div>
              <small className="helper">Tipo de servicio</small>
              <p>{elegida.tipo_servicio || 'No indicado'}</p>
            </div>
            <div>
              <small className="helper">Fecha de recepción</small>
              <p>{fecha(elegida.fecha_creacion)}</p>
            </div>
          </div>
          <h4>Necesidad descrita</h4>
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, marginBottom: 25 }}>
            {elegida.descripcion}
          </p>
          <form onSubmit={guardar}>
            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="sol-estado">Estado de la solicitud</label>
                <select
                  id="sol-estado"
                  className="form-control"
                  value={estado}
                  onChange={(e) => setEstado(e.target.value)}
                >
                  {ESTADOS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="sol-nota">Nota interna (no visible para el cliente)</label>
                <textarea
                  id="sol-nota"
                  className="form-control"
                  rows={4}
                  maxLength={3000}
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Ej.: se llamó para coordinar visita"
                />
              </div>
            </div>
            <button className="btn primary" type="submit" disabled={guardando || cargando}>
              {guardando ? 'Guardando…' : 'Guardar seguimiento'}
            </button>
          </form>
          <SolicitudFlujo
            solicitud={elegida}
            habilitado={FLUJO_COMERCIAL_HABILITADO}
            onActualizada={(data) => {
              setItems((actual) => actual.map((item) => (item.id === data.id ? data : item)));
              setAviso(`Solicitud #${data.id}: avance registrado.`);
            }}
          />
        </section>
      )}
    </div>
  );
}