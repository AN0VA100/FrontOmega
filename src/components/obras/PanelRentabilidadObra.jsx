import React, { useCallback, useEffect, useState } from 'react';
import {
  consultarRentabilidadObra,
  consultarGastosObra,
  rendirGastoObra,
  validarGastoObra,
} from '../../services/rentabilidadObrasApi';
import './panel-rentabilidad-obra.css';
import ComprobanteInput from './ComprobanteInput';
import ComprobanteAcciones from './ComprobanteAcciones';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import { limpiarTexto, parseEntero, propsEntero } from '../../utils/sanitize';

const CLP = (n) =>
  n == null
    ? '—'
    : new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP',
        maximumFractionDigits: 0,
      }).format(Number(n));

const pct = (n) =>
  n == null ? '—' : `${Number(n).toLocaleString('es-CL', { maximumFractionDigits: 2 })}%`;

const CATEGORIAS = [
  { value: 'VIATICO', label: 'Viáticos y alimentación' },
  { value: 'FLETE', label: 'Flete y transporte' },
  { value: 'ARRIENDO', label: 'Arriendo de equipos' },
  { value: 'SUBCONTRATO', label: 'Subcontratación' },
  { value: 'OTRO', label: 'Otro gasto directo' },
];

const descripcionError = (error) => mensajeErrorHttp(error);

const fechaLocal = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const formularioInicial = () => ({
  categoria: 'FLETE',
  descripcion: '',
  monto: '',
  fecha_gasto: fechaLocal(),
  numero_documento: '',
  ruta_comprobante: '',
});

export default function PanelRentabilidadObra({ obraId, rol, vista = 'completa' }) {
  const puedeValidar = ['Administrador General', 'Administración'].includes(rol);
  const puedeRendir = puedeValidar || ['Supervisor de Obras', 'Técnico'].includes(rol);
  const [datos, setDatos] = useState(null);
  const [gastos, setGastos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [formulario, setFormulario] = useState(formularioInicial);

  const recargar = useCallback(async () => {
    const [rent, expense] = await Promise.all([
      consultarRentabilidadObra(obraId),
      consultarGastosObra(obraId),
    ]);
    setDatos(rent);
    setGastos(Array.isArray(expense) ? expense : []);
  }, [obraId]);

  useEffect(() => {
    let mounted = true;
    setCargando(true);
    setError('');
    setExito('');
    Promise.all([consultarRentabilidadObra(obraId), consultarGastosObra(obraId)])
      .then(([rent, expense]) => {
        if (!mounted) return;
        setDatos(rent);
        setGastos(Array.isArray(expense) ? expense : []);
      })
      .catch((e) => {
        if (mounted) setError(descripcionError(e));
      })
      .finally(() => {
        if (mounted) setCargando(false);
      });
    return () => {
      mounted = false;
    };
  }, [obraId]);

  async function ejecutar(nombre, operacion, mensaje) {
    if (ocupado) return false;
    setOcupado(nombre);
    setError('');
    setExito('');
    try {
      await operacion();
      await recargar();
      setExito(mensaje);
      return true;
    } catch (e) {
      setError(descripcionError(e));
      return false;
    } finally {
      setOcupado('');
    }
  }

  async function registrar(event) {
    event.preventDefault();
    const monto = parseEntero(formulario.monto, { min: 1 });
    const descripcion = limpiarTexto(formulario.descripcion, 255);
    if (descripcion.length < 3 || monto === null || !formulario.fecha_gasto) {
      setError('Ingresa una descripción y un monto entero positivo en pesos chilenos.');
      return;
    }
    if (ocupado) return;
    setOcupado('registrar');
    setError('');
    setExito('');
    try {
      await rendirGastoObra(obraId, {
        categoria: formulario.categoria,
        descripcion,
        monto,
        fecha_gasto: formulario.fecha_gasto,
        numero_documento: limpiarTexto(formulario.numero_documento, 50) || null,
        ruta_comprobante: limpiarTexto(formulario.ruta_comprobante, 500) || null,
      });
      await recargar();
      setFormulario(formularioInicial());
      setExito('Gasto registrado como pendiente de aprobación.');
    } catch (e) {
      setError(descripcionError(e));
    } finally {
      setOcupado('');
    }
  }

  const {
    resumen_rentabilidad: r = {},
    comparativa_partidas: c = {},
    alertas: a = {},
    estado_cuenta: cuenta = {},
    flujo_caja: caja = {},
  } = datos || {};

  const filas = [
    ['Materiales de bodega', c.materiales],
    ['Mano de obra', c.mano_obra],
    ['Gastos directos aprobados', c.gastos_directos],
  ];

  return (
    <section className="rent-root" aria-label={`Rentabilidad de obra ${obraId}`}>
      <div className="rent-header">
        <div>
          <h3>
            {vista === 'gastos' ? 'Gastos de la obra' : 'Rentabilidad de la obra'} #{obraId}
          </h3>
          <p className="rent-muted">
            {vista === 'gastos'
              ? 'Rendiciones y aprobaciones'
              : 'Presupuestado frente a ejecutado · importes en CLP'}
          </p>
        </div>
        <button
          type="button"
          className="rent-btn"
          disabled={!!ocupado || cargando}
          onClick={() => ejecutar('recargar', async () => {}, 'Datos actualizados.')}
        >
          Actualizar
        </button>
      </div>

      {cargando && <p role="status">Cargando rentabilidad...</p>}
      {error && (
        <p className="rent-error" role="alert">
          {error}
        </p>
      )}
      {exito && (
        <p className="rent-ok" role="status">
          {exito}
        </p>
      )}

      {vista !== 'gastos' && datos && (
        <>
          {(r.es_estimacion_parcial || a.sin_presupuesto_detallado) && (
            <p className="rent-notice" role="note">
              Rentabilidad provisional: la obra puede seguir en proceso, tener partidas sin registrar o gastos pendientes.
              {a.sin_presupuesto_detallado && ' No hay partidas de presupuesto para comparar costos.'}
            </p>
          )}
          {r.ingreso_estimado_desde_bruto && (
            <p className="rent-notice">
              Presupuesto antiguo: ingreso neto estimado dividiendo el importe bruto por 1,19; verifica si el importe original incluía IVA.
            </p>
          )}
          {(a.alerta_sobrecosto ||
            a.cardex_costo_negativo ||
            a.reversas_cardex_sin_origen_valido) && (
            <p className="rent-alert" role="alert">
              {a.alerta_sobrecosto &&
                `El gasto registrado consume ${pct(a.porcentaje_consumo_presupuesto)} del costo presupuestado. `}
              {a.cardex_costo_negativo &&
                'Revisa las devoluciones: Cardex presenta un costo neto negativo. '}
              {a.reversas_cardex_sin_origen_valido > 0 &&
                `Hay ${a.reversas_cardex_sin_origen_valido} reversas sin origen válido para esta obra.`}
            </p>
          )}

          <div className="rent-kpis">
            <div>
              <small>Ingreso neto presupuestado</small>
              <strong>{CLP(r.ingreso_neto)}</strong>
            </div>
            <div>
              <small>Costos reales registrados</small>
              <strong>{CLP(r.costo_total_real)}</strong>
            </div>
            <div>
              <small>Utilidad estimada</small>
              <strong>{CLP(r.utilidad_neta_real)}</strong>
            </div>
            <div>
              <small>Margen estimado</small>
              <strong>{pct(r.margen_real_porcentaje)}</strong>
            </div>
          </div>

          <h4>Desviación por categoría</h4>
          <div className="rent-scroll">
            <table className="rent-table">
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Presupuestado</th>
                  <th>Ejecutado</th>
                  <th>Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {filas.map(([name, item]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{CLP(item?.monto_cotizado)}</td>
                    <td>{CLP(item?.monto_ejecutado)}</td>
                    <td className={item?.desviacion_clp > 0 ? 'rent-negative' : ''}>
                      {CLP(item?.desviacion_clp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rent-two">
            <div className="rent-subpanel">
              <h4>Gastos por validar</h4>
              <p>
                <strong>{a.gastos_pendientes_aprobacion ?? 0}</strong> pendientes por{' '}
                {CLP(a.monto_gastos_pendientes_aprobacion)}
              </p>
              <p className="rent-muted">
                Solo los gastos aprobados se incorporan al costo real.
              </p>
            </div>
            <div className="rent-subpanel">
              <h4>Cuenta por cobrar · Finanzas</h4>
              <p>
                Total documentado:{' '}
                <strong>{CLP(cuenta.monto_total_bruto ?? cuenta.monto_total)}</strong>
              </p>
              <p>
                Abonos: <strong>{CLP(cuenta.total_abonado)}</strong> · Saldo:{' '}
                <strong>{CLP(cuenta.saldo_pendiente)}</strong>
              </p>
              <p>
                {cuenta.esta_vencida ? <strong>Cuenta vencida</strong> : 'Sin atraso'}
                {cuenta.fecha_vencimiento ? ` · Vence ${cuenta.fecha_vencimiento}` : ' · Sin vencimiento'}
              </p>
              <p className="rent-muted">
                Flujo de caja referencial:{' '}
                {CLP(caja.liquidez_caja ?? caja.liquidez_caja_referencial ?? caja.liquidez_neta)}. No es utilidad neta.
              </p>
            </div>
          </div>
        </>
      )}

      {vista !== 'resumen' && (
        <div className="rent-two">
          {puedeRendir && (
          <div className="rent-subpanel">
            <h4>Rendir gasto operacional</h4>
            <form className="rent-form" onSubmit={registrar}>
              <label>
                Categoría
                <select
                  value={formulario.categoria}
                  onChange={(e) => setFormulario((x) => ({ ...x, categoria: e.target.value }))}
                >
                  {CATEGORIAS.map((x) => (
                    <option key={x.value} value={x.value}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Descripción
                <input
                  required
                  minLength={3}
                  maxLength={255}
                  value={formulario.descripcion}
                  onChange={(e) => setFormulario((x) => ({ ...x, descripcion: e.target.value }))}
                  placeholder="Ej.: flete de repuestos"
                />
              </label>
              <div className="rent-form-row">
                <label>
                  Monto (CLP)
                  <input {...propsEntero({ onValor: (monto) => setFormulario((x) => ({ ...x, monto })) })}
                    required
                    value={formulario.monto}
                  />
                </label>
                <label>
                  Fecha del gasto
                  <input
                    required
                    type="date"
                    value={formulario.fecha_gasto}
                    onChange={(e) => setFormulario((x) => ({ ...x, fecha_gasto: e.target.value }))}
                  />
                </label>
              </div>
              <label>
                Número de documento o boleta (opcional)
                <input
                  maxLength={50}
                  value={formulario.numero_documento}
                  onChange={(e) =>
                    setFormulario((x) => ({ ...x, numero_documento: e.target.value }))
                  }
                />
              </label>
              <ComprobanteInput
                value={formulario.ruta_comprobante}
                onChange={(val) => setFormulario((x) => ({ ...x, ruta_comprobante: val }))}
                disabled={!!ocupado}
              />
              <button type="submit" className="rent-btn rent-primary" disabled={!!ocupado}>
                Registrar gasto pendiente
              </button>
            </form>
          </div>
          )}

          <div className="rent-subpanel">
            <h4>Gastos registrados</h4>
            {gastos.length === 0 ? (
              <p className="rent-muted">Aún no hay gastos rendidos.</p>
            ) : (
              <div className="rent-scroll">
                <table className="rent-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Descripción</th>
                      <th>Monto</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gastos.map((g) => (
                      <tr key={g.id}>
                        <td>{g.fecha_gasto}</td>
                        <td>{g.descripcion}</td>
                        <td>{CLP(g.monto)}</td>
                        <td>
                          {{
                            PENDIENTE: 'Pendiente',
                            APROBADO: 'Aprobado',
                            RECHAZADO: 'Rechazado',
                          }[g.estado_aprobacion] || g.estado_aprobacion}
                        </td>
                        <td>
                          <div className="rent-actions">
                            <ComprobanteAcciones
                              gasto={g}
                              onError={(texto) => setError(texto)}
                            />
                            {puedeValidar && g.estado_aprobacion === 'PENDIENTE' ? (
                              <div className="rent-actions">
                                <button
                                  type="button"
                                  disabled={!!ocupado}
                                  onClick={() =>
                                    ejecutar(
                                      `aprobar-${g.id}`,
                                      () => validarGastoObra(g.id, 'APROBADO'),
                                      'Gasto aprobado e incluido en los costos.'
                                    )
                                  }
                                >
                                  Aprobar
                                </button>
                                <button
                                  type="button"
                                  disabled={!!ocupado}
                                  onClick={() => {
                                    if (window.confirm('¿Rechazar este gasto?')) {
                                      ejecutar(
                                        `rechazar-${g.id}`,
                                        () => validarGastoObra(g.id, 'RECHAZADO'),
                                        'Gasto rechazado.'
                                      );
                                    }
                                  }}
                                >
                                  Rechazar
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}