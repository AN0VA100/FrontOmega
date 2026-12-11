import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from './services/apiClient';
import { money } from './data';
import { getClientes, getPresupuestos } from './services/finanzasApi';
import { aprobarPresupuestoYGenerarCuenta } from './services/obrasCobranzaApi';
import './obras-cobranza.css';

const vencimientoDefault = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function mensajeError(e) {
  const d = e?.response?.data;
  if (e?.response?.status === 403) return 'No tienes permiso para aprobar presupuestos y abrir cuentas.';
  if (e?.response?.status === 401) return 'La sesión venció; inicia sesión nuevamente.';
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') {
    return Object.entries(d)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
      .join(' · ')
      .slice(0, 600);
  }
  return e?.message || 'No fue posible completar la operación.';
}

export default function ObrasParaCobrar({ onRegistrado, refreshTick = 0 }) {
  const [presupuestos, setPresupuestos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [seleccion, setSeleccion] = useState(null);
  const [tipoServicio, setTipoServicio] = useState('Mantención');
  const [tecnicoId, setTecnicoId] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState(vencimientoDefault());
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [pres, clis, tecResp] = await Promise.all([
        getPresupuestos(),
        getClientes(),
        apiClient.get('core/lookups/tecnicos/').catch(() => ({ data: [] })),
      ]);
      setPresupuestos(Array.isArray(pres) ? pres : []);
      setClientes(Array.isArray(clis) ? clis : []);
      setTecnicos(Array.isArray(tecResp?.data) ? tecResp.data : []);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar, refreshTick]);

  const clientesMap = useMemo(
    () => new Map(clientes.map((c) => [Number(c.id), c.razon_social])),
    [clientes]
  );

  const pendientes = useMemo(
    () => presupuestos.filter((p) => p.estado === 'Pendiente'),
    [presupuestos]
  );

  const elegido = pendientes.find((p) => Number(p.id) === Number(seleccion)) || null;

  function preparar(pres) {
    setSeleccion(pres.id);
    setTipoServicio('Mantención');
    setTecnicoId('');
    setFechaVencimiento(vencimientoDefault());
    setError('');
    setAviso('');
  }

  async function aprobar(event) {
    event.preventDefault();
    if (!elegido || guardando) return;
    if (!tipoServicio.trim()) {
      setError('Debes indicar el tipo de servicio de la obra.');
      return;
    }

    setGuardando(true);
    setError('');
    setAviso('');
    try {
      const res = await aprobarPresupuestoYGenerarCuenta(elegido.id, {
        tipo_servicio: tipoServicio.trim(),
        tecnico_id: tecnicoId ? Number(tecnicoId) : null,
        fecha_vencimiento_cuenta: fechaVencimiento || null,
      });
      setAviso(
        res?.mensaje ||
          `Presupuesto #${elegido.id} aprobado. Se generó la Obra y su cuenta por cobrar.`
      );
      setSeleccion(null);
      await cargar();
      if (onRegistrado) await onRegistrado();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div
      className={`card oc-panel ${!cargando && pendientes.length === 0 ? 'oc-panel-empty' : ''}`}
      id="obras-pendientes-cobro"
    >
      <div className="page-heading oc-heading">
        <div>
          <h3>Presupuestos pendientes de aprobación y apertura de cuenta</h3>
          {pendientes.length > 0 && (
            <p className="helper">
              Al aprobar un presupuesto se crea automáticamente la Obra en ejecución y su Cuenta por Cobrar (con IVA 19 %).
            </p>
          )}
        </div>
      </div>

      {pendientes.length > 0 && (
        <div className="oc-count">
          <strong>{pendientes.length}</strong>
          <span>presupuesto(s) pendientes de aprobación</span>
        </div>
      )}

      {cargando && (
        <p className="helper" role="status">
          Consultando presupuestos pendientes...
        </p>
      )}
      {error && (
        <div role="alert" className="error-banner oc-alerta">
          {error}
        </div>
      )}
      {aviso && (
        <div role="status" className="success-banner oc-alerta">
          {aviso}
        </div>
      )}

      {!cargando && pendientes.length === 0 && (
        <p className="helper">No hay presupuestos pendientes de aprobación.</p>
      )}

      {pendientes.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Presupuesto</th>
                <th>Cliente</th>
                <th>Neto</th>
                <th>Total c/IVA</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {pendientes.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>#{p.id}</strong>
                  </td>
                  <td>{clientesMap.get(Number(p.id_cliente)) || `Cliente #${p.id_cliente}`}</td>
                  <td>{money(p.precio_venta_neto)}</td>
                  <td>{money(p.monto_total)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn primary tiny"
                      disabled={guardando}
                      onClick={() => preparar(p)}
                    >
                      {Number(seleccion) === Number(p.id) ? 'Seleccionado' : 'Aprobar y abrir cuenta'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {elegido && (
        <form className="oc-formulario" onSubmit={aprobar}>
          <h4>Aprobar presupuesto #{elegido.id} y generar Obra + Cuenta por Cobrar</h4>
          <p className="helper">
            Cliente:{' '}
            <strong>
              {clientesMap.get(Number(elegido.id_cliente)) || `Cliente #${elegido.id_cliente}`}
            </strong>{' '}
            · Monto cuenta (c/IVA): <strong>{money(elegido.monto_total)}</strong>.
          </p>
          <div className="form-grid">
            <div className="form-field">
              <label>Tipo de servicio *</label>
              <select
                className="form-control"
                value={tipoServicio}
                onChange={(e) => setTipoServicio(e.target.value)}
                required
              >
                <option value="Mantención">Mantención</option>
                <option value="Emergencia">Emergencia</option>
                <option value="Proyecto">Proyecto</option>
                <option value="Climatización">Climatización</option>
              </select>
            </div>
            <div className="form-field">
              <label>Técnico asignado (opcional)</label>
              <select
                className="form-control"
                value={tecnicoId}
                onChange={(e) => setTecnicoId(e.target.value)}
              >
                <option value="">Sin asignar por ahora</option>
                {tecnicos.map((t) => (
                  <option key={t.id_usuario} value={t.id_usuario}>
                    {`${t.first_name || ''} ${t.last_name || ''}`.trim() || t.username} ({t.rut})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Vencimiento de cuenta por cobrar</label>
              <input
                className="form-control"
                type="date"
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
              />
            </div>
          </div>
          <div className="oc-botones">
            <button
              type="button"
              className="btn ghost"
              disabled={guardando}
              onClick={() => setSeleccion(null)}
            >
              Cancelar
            </button>
            <button className="btn primary" disabled={guardando} type="submit">
              {guardando ? 'Aprobando...' : 'Confirmar aprobación y crear cuenta'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}