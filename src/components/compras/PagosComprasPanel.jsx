import FiltrosCuenta, { coincideCuenta } from '../finanzas/FiltrosCuenta';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  getPagosDocumentoCompra,
  registrarPagoCompra,
  anularPagoCompra,
} from '../../services/pagosComprasApi';
import './pagos-compras-panel.css';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import { limpiarTexto, parseEntero, propsEntero } from '../../utils/sanitize';

const clp = (n) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const mensaje = (error) => mensajeErrorHttp(error);

export default function PagosComprasPanel({ documentos = [] }) {
  const sesion = useAuthStore((state) => state.session);
  const rolActual = sesion?.nombre_rol || sesion?.claims?.nombre_rol;
  const puedeGestionar = ['Administrador General', 'Administración'].includes(rolActual);

  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroVence, setFiltroVence] = useState('');
  const opciones = useMemo(
    () => documentos.filter((d) => ['Factura', 'Boleta'].includes(d.tipo_documento) && coincideCuenta(
      { estado: d.estado_pago, saldo: d.saldo_pendiente, vencida: d.esta_vencido, vence: d.fecha_vencimiento },
      filtroEstado, filtroVence,
    )),
    [documentos, filtroEstado, filtroVence]
  );
  const saldoFiltrado = opciones.reduce((s, d) => s + Number(d.saldo_pendiente || 0), 0);

  const [id, setId] = useState('');
  const [buscarDocumento, setBuscarDocumento] = useState('');
  const [mostrarHistorial, setMostrarHistorial] = useState(false);

  const opcionesVisibles = useMemo(() => {
    const consulta = buscarDocumento.toLocaleLowerCase('es-CL').trim();
    return opciones.filter(
      (d) =>
        String(d.id) === String(id) ||
        [d.folio, d.tipo_documento, d.id].some((valor) =>
          String(valor || '').toLocaleLowerCase('es-CL').includes(consulta)
        )
    );
  }, [buscarDocumento, id, opciones]);

  const [resumen, setResumen] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pago, setPago] = useState({
    tipo_pago: 'ABONO',
    monto: '',
    fecha_pago: hoy(),
    medio_pago: 'TRANSFERENCIA',
    referencia_comprobante: '',
  });
  const [anulandoId, setAnulandoId] = useState(null);
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    if (!id || !opciones.some((d) => String(d.id) === String(id))) {
      setId(opciones[0] ? String(opciones[0].id) : '');
    }
  }, [opciones, id]);

  const actualizar = useCallback(async () => {
    if (!id) {
      setResumen(null);
      return;
    }
    setCargando(true);
    setError('');
    try {
      const data = await getPagosDocumentoCompra(id);
      setResumen(data);
    } catch (err) {
      setError(mensaje(err));
      setResumen(null);
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    actualizar();
  }, [actualizar]);

  useEffect(() => {
    setOk('');
    setError('');
    setMostrarHistorial(false);
    setAnulandoId(null);
    setMotivo('');
  }, [id]);

  async function registrar(e) {
    e.preventDefault();
    if (guardando) return;
    const monto = parseEntero(pago.monto, { min: 1 });
    if (monto === null || monto > Number(resumen?.saldo_pendiente)) {
      setError('El monto debe ser un entero mayor a 0 y no superar el saldo pendiente.');
      return;
    }
    setGuardando(true);
    setError('');
    setOk('');
    try {
      await registrarPagoCompra(id, {
        tipo_pago: pago.tipo_pago,
        monto,
        fecha_pago: pago.fecha_pago,
        medio_pago: pago.medio_pago,
        referencia_comprobante: limpiarTexto(pago.referencia_comprobante, 100) || null,
      });
      setPago((p) => ({ ...p, monto: '', referencia_comprobante: '' }));
      await actualizar();
      setOk('Pago registrado. Se actualizó el saldo del documento.');
    } catch (err) {
      setError(mensaje(err));
    } finally {
      setGuardando(false);
    }
  }

  async function anular(pagoId) {
    setGuardando(true);
    setError('');
    setOk('');
    try {
      await anularPagoCompra(pagoId, limpiarTexto(motivo, 500));
      setAnulandoId(null);
      setMotivo('');
      await actualizar();
      setOk('Pago anulado. Se restituyó su importe al saldo.');
    } catch (err) {
      setError(mensaje(err));
    } finally {
      setGuardando(false);
    }
  }

  if (!sesion) return null;

  return (
    <section className="omega-pagos-compras">
      <div className="opc-top">
        <div>
          <h3>Pagos a proveedores</h3>
          <p>Abonos y saldo de facturas y boletas. Registros internos con bitácora de auditoría.</p>
        </div>
        <button type="button" onClick={actualizar} disabled={cargando || !id} className="opc-btn">
          Actualizar
        </button>
      </div>

      {opciones.length === 0 ? (
        <p>No hay facturas o boletas disponibles para registrar pagos.</p>
      ) : (
        <>
          <label className="opc-field opc-buscar-documento">
            Buscar factura o boleta
            <input
              type="search"
              placeholder="Folio, número o tipo de documento"
              value={buscarDocumento}
              onChange={(e) => setBuscarDocumento(e.target.value)}
            />
          </label>

          <label className="opc-field">
            Documento de compra
            <select
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                setResumen(null);
              }}
            >
              {opcionesVisibles.map((d) => (
                <option key={d.id} value={d.id}>
                  #{d.id} · {d.tipo_documento} {d.folio} · {clp(d.total_final)}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p role="alert" className="opc-error">
              {error}
            </p>
          )}
          {ok && (
            <p role="status" className="opc-ok">
              {ok}
            </p>
          )}

          {cargando ? (
            <p>Consultando cuenta por pagar…</p>
          ) : (
            resumen && (
              <>
                <div className="opc-kpis">
                  <div>
                    <small>Total del documento</small>
                    <strong>{clp(resumen.total_final)}</strong>
                  </div>
                  <div>
                    <small>Pagado</small>
                    <strong>{clp(resumen.total_pagado)}</strong>
                  </div>
                  <div>
                    <small>Saldo pendiente</small>
                    <strong>{clp(resumen.saldo_pendiente)}</strong>
                  </div>
                  <div>
                    <small>Estado</small>
                    <strong>
                      {resumen.esta_vencido
                        ? 'Vencido'
                        : { PENDIENTE: 'Pendiente', ABONADA: 'Abonada', PAGADA: 'Pagada' }[
                            resumen.estado_pago
                          ] || resumen.estado_pago}
                    </strong>
                  </div>
                </div>

                {resumen.fecha_vencimiento && (
                  <p className="helper">Vencimiento del documento: {resumen.fecha_vencimiento}</p>
                )}

                {puedeGestionar && resumen.saldo_pendiente > 0 && (
                  <form className="opc-form" onSubmit={registrar}>
                    <h4>Registrar pago</h4>
                    <div className="opc-grid">
                      <label>
                        Tipo
                        <select
                          value={pago.tipo_pago}
                          onChange={(e) =>
                            setPago({
                              ...pago,
                              tipo_pago: e.target.value,
                              monto:
                                e.target.value === 'PAGO_TOTAL'
                                  ? String(resumen.saldo_pendiente)
                                  : '',
                            })
                          }
                        >
                          <option value="ABONO">Abono parcial</option>
                          <option value="PAGO_TOTAL">Pago total</option>
                        </select>
                      </label>
                      <label>
                        Monto (CLP)
                        <input {...propsEntero({ max: resumen.saldo_pendiente, onValor: (monto) => setPago((p) => ({ ...p, monto })) })}
                          required
                          value={pago.monto}
                        />
                      </label>
                      <label>
                        Fecha
                        <input
                          type="date"
                          required
                          value={pago.fecha_pago}
                          onChange={(e) => setPago({ ...pago, fecha_pago: e.target.value })}
                        />
                      </label>
                      <label>
                        Medio de pago
                        <select
                          value={pago.medio_pago}
                          onChange={(e) => setPago({ ...pago, medio_pago: e.target.value })}
                        >
                          <option value="TRANSFERENCIA">Transferencia</option>
                          <option value="EFECTIVO">Efectivo</option>
                          <option value="CHEQUE">Cheque</option>
                          <option value="TARJETA">Tarjeta</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      Referencia bancaria o boleta (opcional)
                      <input
                        maxLength={100}
                        value={pago.referencia_comprobante}
                        onChange={(e) =>
                          setPago({ ...pago, referencia_comprobante: e.target.value })
                        }
                        placeholder="Ej. transferencia 123456"
                      />
                    </label>
                    <button type="submit" className="opc-btn opc-primary" disabled={guardando}>
                      {guardando ? 'Registrando…' : 'Confirmar pago'}
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  className="opc-btn opc-historial-toggle"
                  aria-expanded={mostrarHistorial}
                  onClick={() => setMostrarHistorial((v) => !v)}
                >
                  {mostrarHistorial
                    ? 'Ocultar historial'
                    : `Ver historial (${(resumen.pagos || []).length})`}
                </button>

                {mostrarHistorial && (
                  <div className="opc-historial-contenido">
                    {!(resumen.pagos || []).length ? (
                      <p>Aún no hay pagos registrados.</p>
                    ) : (
                      <div className="opc-table-wrap">
                        <table className="opc-table">
                          <thead>
                            <tr>
                              <th>Fecha</th>
                              <th>Monto</th>
                              <th>Medio</th>
                              <th>Referencia</th>
                              <th>Estado</th>
                              <th>Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {resumen.pagos.map((item) => (
                              <tr key={item.id}>
                                <td>{item.fecha_pago}</td>
                                <td>{clp(item.monto)}</td>
                                <td>{item.medio_pago}</td>
                                <td>{item.referencia_comprobante || '—'}</td>
                                <td>
                                  {item.estado === 'ACTIVO'
                                    ? 'Vigente'
                                    : item.estado === 'ANULADO'
                                      ? 'Anulado'
                                      : item.estado}
                                </td>
                                <td>
                                  {puedeGestionar && item.estado === 'ACTIVO' && (
                                    <button
                                      type="button"
                                      className="opc-btn"
                                      onClick={() => {
                                        setAnulandoId(item.id);
                                        setMotivo('');
                                      }}
                                    >
                                      Anular
                                    </button>
                                  )}
                                  {anulandoId === item.id && (
                                    <div className="opc-void">
                                      <label>
                                        Motivo de anulación (mín. 5 caracteres)
                                        <input
                                          value={motivo}
                                          maxLength={500}
                                          onChange={(e) => setMotivo(e.target.value)}
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        className="opc-btn"
                                        disabled={guardando || motivo.trim().length < 5}
                                        onClick={() => anular(item.id)}
                                      >
                                        Confirmar anulación
                                      </button>
                                      <button
                                        type="button"
                                        className="opc-btn"
                                        onClick={() => setAnulandoId(null)}
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
        </>
      )}
    </section>
  );
}