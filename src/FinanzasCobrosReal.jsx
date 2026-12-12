import FiltrosCuenta, { coincideCuenta } from './components/finanzas/FiltrosCuenta';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ObrasParaCobrar from './ObrasParaCobrar';
import { money } from './data';
import { getObrasParaCobrar } from './services/obrasCobranzaApi';
import {
  getCuentaYPagosObra,
  registrarPagoObra,
  anularPagoObra,
} from './services/finanzasCobrosApi';
import './finanzas-cobros.css';
import { mensajeErrorHttp } from './utils/httpErrors';
import { limpiarTexto, parseEntero, propsEntero } from './utils/sanitize';

const hoy = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
};

const mensajeError = (error) => mensajeErrorHttp(error);

export default function FinanzasCobrosReal() {
  const location = useLocation();
  const obraQuery = Number(new URLSearchParams(location.search).get('obra') || 0);

  const [cuentasObras, setCuentasObras] = useState([]);
  const [refrescarPendientes, setRefrescarPendientes] = useState(0);
  const [obraSeleccionadaId, setObraSeleccionadaId] = useState(null);
  const [detalleCuenta, setDetalleCuenta] = useState(null);
  const [tipoPago, setTipoPago] = useState('ABONO');
  const [montoPago, setMontoPago] = useState('');
  const [anulandoPagoId, setAnulandoPagoId] = useState(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroVence, setFiltroVence] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const actualizar = useCallback(async () => {
    setCargando(true);
    try {
      const listaCuentas = await getObrasParaCobrar();
      setCuentasObras(listaCuentas);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  const actualizarTodo = useCallback(() => {
    setRefrescarPendientes((v) => v + 1);
    return actualizar();
  }, [actualizar]);

  useEffect(() => {
    actualizar();
  }, [actualizar]);

  useEffect(() => {
    if (obraQuery > 0 && cuentasObras.some((item) => Number(item.id) === obraQuery)) {
      seleccionarObra(obraQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obraQuery, cuentasObras.length]);

  const resumenKpis = useMemo(() => {
    let facturado = 0;
    let cobrado = 0;
    let pendiente = 0;
    let vencido = 0;

    for (const item of cuentasObras) {
      const c = item.cuenta || {};
      facturado += Number(c.monto_total || 0);
      cobrado += Number(c.total_abonado || 0);
      pendiente += Number(c.saldo_pendiente || 0);
      if (c.esta_vencida && Number(c.saldo_pendiente || 0) > 0) {
        vencido += Number(c.saldo_pendiente || 0);
      }
    }
    return { facturado, cobrado, pendiente, vencido };
  }, [cuentasObras]);

  const itemElegido =
    cuentasObras.find((item) => Number(item.id) === Number(obraSeleccionadaId)) || null;

  async function seleccionarObra(obraId) {
    if (guardando) return;
    if (!obraId) {
      setObraSeleccionadaId(null);
      setDetalleCuenta(null);
      return;
    }
    setObraSeleccionadaId(obraId);
    setDetalleCuenta(null);
    setTipoPago('ABONO');
    setMontoPago('');
    setAnulandoPagoId(null);
    setMotivoAnulacion('');
    setError('');
    setAviso('');
    try {
      const data = await getCuentaYPagosObra(obraId);
      setDetalleCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function handleRegistrarPago(event) {
    event.preventDefault();
    if (!itemElegido || !detalleCuenta || guardando) return;
    const formulario = event.currentTarget;
    const datos = new FormData(formulario);
    const monto = parseEntero(montoPago, { min: 1 });

    if (monto === null || monto > detalleCuenta.saldo_pendiente) {
      setError(`El monto debe estar entre $1 y ${money(detalleCuenta.saldo_pendiente)}.`);
      return;
    }

    setGuardando(true);
    setError('');
    setAviso('');
    try {
      await registrarPagoObra(itemElegido.id, {
        tipo_pago: tipoPago,
        monto,
        fecha_pago: String(datos.get('fecha_pago')),
        medio_pago: String(datos.get('medio_pago')),
        referencia_comprobante: limpiarTexto(datos.get('referencia_comprobante'), 100) || null,
      });
      setAviso(`Pago de ${money(monto)} registrado en Obra #${itemElegido.id}.`);
      setTipoPago('ABONO');
      setMontoPago('');
      formulario.reset();

      const [nuevoDetalle] = await Promise.all([
        getCuentaYPagosObra(itemElegido.id),
        actualizar(),
      ]);
      setDetalleCuenta(nuevoDetalle);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  async function handleAnularPago(pagoId) {
    if (!itemElegido || guardando) return;
    if (limpiarTexto(motivoAnulacion, 500).length < 5) {
      setError('Debes indicar un motivo de anulación de al menos 5 caracteres.');
      return;
    }

    setGuardando(true);
    setError('');
    setAviso('');
    try {
      await anularPagoObra(pagoId, limpiarTexto(motivoAnulacion, 500));
      setAnulandoPagoId(null);
      setMotivoAnulacion('');
      setAviso(`Pago #${pagoId} anulado y saldo restituido.`);
      const [nuevoDetalle] = await Promise.all([
        getCuentaYPagosObra(itemElegido.id),
        actualizar(),
      ]);
      setDetalleCuenta(nuevoDetalle);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  const cuentasFiltradas = cuentasObras.filter((i) => coincideCuenta(
    { estado: i.cuenta?.estado, saldo: i.cuenta?.saldo_pendiente, vencida: i.cuenta?.esta_vencida, vence: i.cuenta?.fecha_vencimiento },
    filtroEstado, filtroVence,
  ));

  return (
    <section className="fin-seccion">
      <div className="page-heading fin-cabecera">
        <p className="helper">
          Control de cuentas por cobrar por obra, abonos parciales y anulaciones auditadas.
        </p>
        <div className="page-actions">
          <button
            type="button"
            className="btn ghost"
            disabled={guardando || cargando}
            onClick={actualizarTodo}
          >
            {cargando ? 'Actualizando...' : 'Actualizar cobros'}
          </button>
        </div>
      </div>

      <div className="fin-nota">
        <strong>Importante:</strong> los cobros corresponden a cuentas internas asociadas a presupuestos aprobados; no emiten DTE ante el SII.
      </div>

      {error && (
        <div role="alert" className="error-banner fin-mensaje">
          {error}
        </div>
      )}
      {aviso && (
        <div role="status" className="success-banner fin-mensaje">
          {aviso}
        </div>
      )}

      <div className="fin-indicadores">
        {[
          ['Facturado en cuentas', money(resumenKpis.facturado)],
          ['Cobrado acumulado', money(resumenKpis.cobrado)],
          ['Pendiente de cobro', money(resumenKpis.pendiente)],
          ['Saldo vencido', money(resumenKpis.vencido)],
        ].map(([titulo, valor]) => (
          <div key={titulo} className="card fin-indicador">
            <small>{titulo}</small>
            <strong>{cargando ? '—' : valor}</strong>
          </div>
        ))}
      </div>

      <ObrasParaCobrar onRegistrado={actualizar} refreshTick={refrescarPendientes} />

      <div className="card fin-panel">
        <div className="page-heading">
          <h3>Cuentas por cobrar de obras</h3>
          <span className="helper">{cuentasObras.length} cuenta(s) registrada(s)</span>
        </div>

        <FiltrosCuenta estado={filtroEstado} onEstado={setFiltroEstado} vence={filtroVence} onVence={setFiltroVence}
          saldo={cuentasFiltradas.reduce((s, i) => s + Number(i.cuenta?.saldo_pendiente || 0), 0)} />

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Obra</th>
                <th>Cliente</th>
                <th>Total c/IVA</th>
                <th>Cobrado</th>
                <th>Saldo</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {cuentasFiltradas.map((item) => {
                const c = item.cuenta || {};
                const estaVencida = Boolean(c.esta_vencida && Number(c.saldo_pendiente) > 0);
                const etiquetaEstado = estaVencida
                  ? 'Vencida'
                  : { PENDIENTE: 'Pendiente', ABONADA: 'Abonada', PAGADA: 'Pagada' }[c.estado] ||
                    c.estado;

                return (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        Obra #{item.id} · {item.tipo_servicio}
                      </strong>
                      <small>
                        {c.fecha_vencimiento ? `Vence ${c.fecha_vencimiento}` : 'Sin vencimiento'}
                      </small>
                    </td>
                    <td>
                      {item.cliente_nombre}
                      {item.cliente_rut ? ` (${item.cliente_rut})` : ''}
                    </td>
                    <td>{money(c.monto_total)}</td>
                    <td>{money(c.total_abonado)}</td>
                    <td>{money(c.saldo_pendiente)}</td>
                    <td>
                      <span className="tag">{etiquetaEstado}</span>
                    </td>
                    <td>
                      <div className="fin-acciones">
                        <button
                          type="button"
                          className="btn tiny ghost"
                          onClick={() => seleccionarObra(item.id)}
                        >
                          {Number(obraSeleccionadaId) === Number(item.id)
                            ? 'Seleccionada'
                            : 'Ver / Cobrar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!cuentasObras.length && !cargando && (
          <p className="helper">
            Aún no hay cuentas por cobrar generadas. Aprueba un presupuesto para abrir su cuenta.
          </p>
        )}
      </div>

      {itemElegido && detalleCuenta && (
        <div className="card fin-panel" id="fin-cobro-panel">
          <div className="page-heading">
            <div>
              <h3>
                Cobros de Obra #{itemElegido.id} ({itemElegido.cliente_nombre})
              </h3>
              <p className="helper">
                Total cuenta: <strong>{money(detalleCuenta.monto_total)}</strong> · Saldo por cobrar:{' '}
                <strong>{money(detalleCuenta.saldo_pendiente)}</strong>
              </p>
            </div>
            <button className="btn ghost" type="button" onClick={() => seleccionarObra(null)}>
              Cerrar
            </button>
          </div>

          {detalleCuenta.saldo_pendiente > 0 && (
            <form onSubmit={handleRegistrarPago}>
              <div className="form-grid">
                <div className="form-field">
                  <label>Tipo de pago *</label>
                  <select
                    className="form-control"
                    value={tipoPago}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTipoPago(val);
                      if (val === 'PAGO_TOTAL') {
                        setMontoPago(String(detalleCuenta.saldo_pendiente));
                      } else {
                        setMontoPago('');
                      }
                    }}
                  >
                    <option value="ABONO">Abono parcial</option>
                    <option value="PAGO_TOTAL">Pago total</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Monto a registrar (CLP) *</label>
                  <input {...propsEntero({ max: detalleCuenta.saldo_pendiente, onValor: setMontoPago })}
                    className="form-control"
                    value={montoPago}
                    required
                  />
                </div>

                <div className="form-field">
                  <label>Fecha del pago *</label>
                  <input
                    className="form-control"
                    name="fecha_pago"
                    type="date"
                    defaultValue={hoy()}
                    required
                  />
                </div>

                <div className="form-field">
                  <label>Medio de pago *</label>
                  <select className="form-control" name="medio_pago" defaultValue="TRANSFERENCIA">
                    <option value="TRANSFERENCIA">Transferencia Electrónica</option>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="TARJETA">Tarjeta Débito/Crédito</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Referencia del comprobante (opcional)</label>
                  <input
                    className="form-control"
                    name="referencia_comprobante"
                    maxLength="100"
                    placeholder="N° de transferencia o cheque"
                  />
                </div>
              </div>

              <button className="btn primary" disabled={guardando} type="submit">
                {guardando ? 'Registrando...' : 'Registrar pago'}
              </button>
            </form>
          )}

          {detalleCuenta.saldo_pendiente === 0 && (
            <div className="fin-nota">Esta cuenta se encuentra completamente pagada.</div>
          )}

          <h4 className="fin-historial-titulo">Historial de pagos</h4>
          {(detalleCuenta.pagos || []).length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Importe</th>
                    <th>Medio</th>
                    <th>Referencia</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {detalleCuenta.pagos.map((p) => (
                    <tr key={p.id}>
                      <td>{p.fecha_pago}</td>
                      <td>{p.tipo_pago === 'PAGO_TOTAL' ? 'Pago total' : 'Abono'}</td>
                      <td>{money(p.monto)}</td>
                      <td>{p.medio_pago}</td>
                      <td>{p.referencia_comprobante || '—'}</td>
                      <td>{p.estado === 'ACTIVO' ? 'Activo' : 'Anulado'}</td>
                      <td>
                        {p.estado === 'ACTIVO' && (
                          <button
                            type="button"
                            className="btn tiny subtle"
                            disabled={guardando}
                            onClick={() => {
                              setAnulandoPagoId(p.id);
                              setMotivoAnulacion('');
                            }}
                          >
                            Anular
                          </button>
                        )}
                        {anulandoPagoId === p.id && (
                          <div style={{ marginTop: 6 }}>
                            <input
                              className="form-control"
                              placeholder="Motivo de anulación (mín. 5 caracteres)"
                              value={motivoAnulacion}
                              maxLength={500}
                              onChange={(e) => setMotivoAnulacion(e.target.value)}
                            />
                            <div className="fin-acciones" style={{ marginTop: 4 }}>
                              <button
                                type="button"
                                className="btn tiny primary"
                                disabled={guardando || motivoAnulacion.trim().length < 5}
                                onClick={() => handleAnularPago(p.id)}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                className="btn tiny ghost"
                                onClick={() => setAnulandoPagoId(null)}
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="helper">Sin pagos registrados para esta obra.</p>
          )}
        </div>
      )}
    </section>
  );
}