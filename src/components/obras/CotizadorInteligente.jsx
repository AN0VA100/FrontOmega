import React, { useCallback, useEffect, useState } from 'react';
import {
  TIPOS_COTIZACION,
  consultarPresupuesto,
  agregarPartida,
  borrarPartida,
  sugerirPrecio,
  aprobarYCrearObra,
  buscarArticulosActivos,
  buscarTecnicos,
  normalizarLista,
  mensajeApi,
} from '../../services/cotizadorApi';
import './cotizador-inteligente.css';

const clp = (n) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const numero = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

const vencimientoDefault = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function CotizadorInteligente({ presupuestoId, onAprobado }) {
  const [presupuesto, setPresupuesto] = useState(null);
  const [articulos, setArticulos] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [previsualizacion, setPrevisualizacion] = useState(null);
  const [partida, setPartida] = useState({
    tipo_item: 'MATERIAL',
    articulo: '',
    descripcion: '',
    cantidad: '1',
    costo_unitario_estimado: '',
  });
  const [margen, setMargen] = useState('30');
  const [imprevistos, setImprevistos] = useState('5');
  const [tipoServicio, setTipoServicio] = useState('Mantención');
  const [tecnicoId, setTecnicoId] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState(vencimientoDefault());

  const recargar = useCallback(async () => {
    const actual = await consultarPresupuesto(presupuestoId);
    setPresupuesto(actual);
    return actual;
  }, [presupuestoId]);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError('');
    setAviso('');
    setPrevisualizacion(null);
    Promise.allSettled([
      consultarPresupuesto(presupuestoId),
      buscarArticulosActivos(),
      buscarTecnicos(),
    ]).then(([p, a, t]) => {
      if (!activo) return;
      if (p.status === 'fulfilled') {
        setPresupuesto(p.value);
        setMargen(String(p.value.margen_objetivo_porcentaje ?? 30));
        setImprevistos(String(p.value.factor_imprevistos_porcentaje ?? 5));
      } else {
        setError(mensajeApi(p.reason));
      }
      if (a.status === 'fulfilled') setArticulos(normalizarLista(a.value));
      if (t.status === 'fulfilled') setTecnicos(normalizarLista(t.value));
      setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, [presupuestoId]);

  const hacer = async (accion, operacion, mensaje) => {
    if (ocupado) return null;
    setOcupado(accion);
    setError('');
    setAviso('');
    try {
      const respuesta = await operacion();
      await recargar();
      setAviso(mensaje);
      return respuesta;
    } catch (e) {
      setError(mensajeApi(e));
      return null;
    } finally {
      setOcupado('');
    }
  };

  const bloqueado = presupuesto?.estado !== 'Pendiente';
  const analisis = previsualizacion || presupuesto?.analisis_teorico || {};
  const semaforo = analisis.nivel_alerta || 'ROJO';
  const partidas = presupuesto?.detalles || [];

  const agregar = async (event) => {
    event.preventDefault();
    if (bloqueado) return;
    const cantidad = numero(partida.cantidad);
    const costo = partida.costo_unitario_estimado === '' ? 0 : numero(partida.costo_unitario_estimado);
    if (cantidad <= 0 || costo < 0 || !Number.isSafeInteger(costo)) {
      setError('Cantidad o costo unitario inválido.');
      return;
    }
    if (partida.tipo_item === 'MATERIAL' && !partida.articulo) {
      setError('Selecciona un artículo.');
      return;
    }
    if (partida.tipo_item !== 'MATERIAL' && !partida.descripcion.trim()) {
      setError('Escribe una descripción.');
      return;
    }
    const payload = {
      tipo_item: partida.tipo_item,
      cantidad: String(cantidad),
      costo_unitario_estimado: costo,
      ...(partida.tipo_item === 'MATERIAL'
        ? { articulo: Number(partida.articulo) }
        : { descripcion: partida.descripcion.trim() }),
    };
    const ok = await hacer(
      'agregar',
      () => agregarPartida(presupuestoId, payload),
      'Partida guardada en el presupuesto.'
    );
    if (ok) {
      setPartida({
        tipo_item: 'MATERIAL',
        articulo: '',
        descripcion: '',
        cantidad: '1',
        costo_unitario_estimado: '',
      });
      setPrevisualizacion(null);
    }
  };

  const precio = async (aplicar) => {
    if (bloqueado) return;
    const m = Number(margen);
    const i = Number(imprevistos);
    if (!Number.isFinite(m) || m < 0 || m >= 95 || !Number.isFinite(i) || i < 0 || i > 100) {
      setError('Margen: entre 0 y menos de 95%. Imprevistos: de 0 a 100%.');
      return;
    }
    if (aplicar && !window.confirm('¿Aplicar y guardar el precio sugerido en este presupuesto?')) {
      return;
    }
    const r = await hacer(
      aplicar ? 'aplicar' : 'simular',
      () =>
        sugerirPrecio(presupuestoId, {
          margen_objetivo: m,
          imprevistos: i,
          aplicar,
        }),
      aplicar ? 'Precio sugerido aplicado.' : 'Precio sugerido calculado. Aún no se ha guardado.'
    );
    if (r) setPrevisualizacion(aplicar ? null : r);
  };

  const aprobar = async (event) => {
    event.preventDefault();
    if (bloqueado) return;
    if (!window.confirm('¿Aprobar este presupuesto y generar la Obra y Cuenta por Cobrar?')) {
      return;
    }
    const res = await hacer(
      'aprobar',
      () =>
        aprobarYCrearObra(presupuestoId, {
          tipo_servicio: tipoServicio.trim() || 'Mantención',
          tecnico_id: tecnicoId ? Number(tecnicoId) : null,
          fecha_vencimiento_cuenta: fechaVencimiento || null,
        }),
      'Presupuesto aprobado. Obra y Cuenta por Cobrar generadas.'
    );
    if (res) {
      setPrevisualizacion(null);
      await onAprobado?.(res);
    }
  };

  if (cargando) return <p role="status">Cargando cotizador...</p>;
  if (!presupuesto) {
    return (
      <div role="alert" className="cot-error">
        {error || 'No se encontró el presupuesto.'}
      </div>
    );
  }

  return (
    <section className="cot-root" aria-label="Cotizador inteligente">
      <header className="cot-header">
        <div>
          <h2>Cotizador inteligente · Presupuesto #{presupuesto.id}</h2>
          <p>
            Estado: <strong>{presupuesto.estado}</strong> · Cliente #{presupuesto.id_cliente}
          </p>
        </div>
      </header>
      {error && (
        <p className="cot-error" role="alert">
          {error}
        </p>
      )}
      {aviso && (
        <p className="cot-success" role="status">
          {aviso}
        </p>
      )}
      <div className="cot-columns">
        <div className="cot-main">
          <h3>Partidas presupuestadas</h3>
          <div className="cot-scroll">
            <table>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Descripción</th>
                  <th>Cantidad</th>
                  <th>Costo unitario</th>
                  <th>Subtotal</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {partidas.map((p) => (
                  <tr key={p.id}>
                    <td>{p.tipo_item}</td>
                    <td>{p.articulo_nombre || p.descripcion}</td>
                    <td>{p.cantidad}</td>
                    <td>{clp(p.costo_unitario_estimado)}</td>
                    <td>{clp(p.subtotal_costo)}</td>
                    <td>
                      {!bloqueado && (
                        <button
                          type="button"
                          disabled={!!ocupado}
                          onClick={() => {
                            if (window.confirm('¿Eliminar esta partida?')) {
                              hacer('eliminar', () => borrarPartida(p.id), 'Partida eliminada.').then(
                                (ok) => {
                                  if (ok !== null) setPrevisualizacion(null);
                                }
                              );
                            }
                          }}
                        >
                          Eliminar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!partidas.length && <p>No hay partidas. Agrega la primera para calcular costos.</p>}
          {!bloqueado && (
            <form onSubmit={agregar} className="cot-form">
              <h3>Agregar partida</h3>
              <label>
                Tipo de partida
                <select
                  value={partida.tipo_item}
                  onChange={(e) =>
                    setPartida((p) => ({
                      ...p,
                      tipo_item: e.target.value,
                      articulo: '',
                      descripcion: '',
                      costo_unitario_estimado: '',
                    }))
                  }
                >
                  {TIPOS_COTIZACION.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              {partida.tipo_item === 'MATERIAL' ? (
                <label>
                  Artículo de bodega
                  <select
                    required
                    value={partida.articulo}
                    onChange={(e) => {
                      const item = articulos.find((x) => String(x.id) === e.target.value);
                      setPartida((p) => ({
                        ...p,
                        articulo: e.target.value,
                        descripcion: item?.nombre || '',
                        costo_unitario_estimado:
                          item?.ultimo_costo != null ? String(item.ultimo_costo) : '',
                      }));
                    }}
                  >
                    <option value="">Seleccionar artículo</option>
                    {articulos.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.codigo_interno ? `${x.codigo_interno} · ` : ''}
                        {x.nombre}
                        {x.ultimo_costo != null ? ` (${clp(x.ultimo_costo)})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label>
                  Descripción
                  <input
                    required
                    maxLength={255}
                    value={partida.descripcion}
                    onChange={(e) => setPartida((p) => ({ ...p, descripcion: e.target.value }))}
                  />
                </label>
              )}
              <div className="cot-fields">
                <label>
                  {partida.tipo_item === 'MANO_OBRA' ? 'Horas' : 'Cantidad'}
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={partida.cantidad}
                    onChange={(e) => setPartida((p) => ({ ...p, cantidad: e.target.value }))}
                  />
                </label>
                <label>
                  Costo unitario estimado (CLP)
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={partida.costo_unitario_estimado}
                    placeholder={
                      partida.tipo_item === 'MATERIAL'
                        ? '0 = último costo registrado'
                        : 'Costo en pesos'
                    }
                    onChange={(e) =>
                      setPartida((p) => ({ ...p, costo_unitario_estimado: e.target.value }))
                    }
                  />
                </label>
              </div>
              <button className="cot-primary" disabled={!!ocupado}>
                Guardar partida
              </button>
            </form>
          )}
        </div>

        <aside className="cot-panel">
          <h3>Rentabilidad teórica</h3>
          <p className={`cot-semaforo cot-${semaforo.toLowerCase()}`}>Semáforo: {semaforo}</p>
          <dl>
            <dt>Costo teórico total</dt>
            <dd>{clp(analisis.costo_teorico_total ?? presupuesto.costo_teorico_total)}</dd>
            <dt>Precio venta neto</dt>
            <dd>{clp(analisis.precio_venta_neto ?? presupuesto.precio_venta_neto)}</dd>
            <dt>Utilidad neta proyectada</dt>
            <dd>{clp(analisis.utilidad_teorica_neta)}</dd>
            <dt>Margen estimado</dt>
            <dd>{numero(analisis.margen_real_porcentaje).toLocaleString('es-CL')}%</dd>
            <dt>IVA (19%)</dt>
            <dd>{clp(analisis.iva_estimado ?? presupuesto.iva_estimado)}</dd>
            <dt>Total bruto</dt>
            <dd>{clp(analisis.monto_total_bruto ?? presupuesto.monto_total)}</dd>
          </dl>

          {!bloqueado && (
            <div className="cot-form">
              <div className="cot-fields">
                <label>
                  Margen objetivo (%)
                  <input
                    type="number"
                    min="0"
                    max="94.99"
                    step="0.01"
                    value={margen}
                    onChange={(e) => setMargen(e.target.value)}
                  />
                </label>
                <label>
                  Imprevistos (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={imprevistos}
                    onChange={(e) => setImprevistos(e.target.value)}
                  />
                </label>
              </div>
              <button type="button" disabled={!!ocupado} onClick={() => precio(false)}>
                Simular precio
              </button>
              {previsualizacion && (
                <p>
                  Precio sugerido neto:{' '}
                  <strong>{clp(previsualizacion?.sugerencia?.precio_neto_sugerido)}</strong>
                </p>
              )}
              <button
                type="button"
                className="cot-primary"
                disabled={!!ocupado || !partidas.length}
                onClick={() => precio(true)}
              >
                Aplicar precio sugerido
              </button>
            </div>
          )}

          {!bloqueado && (
            <form onSubmit={aprobar} className="cot-form" style={{ marginTop: 16 }}>
              <h4>Aprobar y generar Obra</h4>
              <label>
                Tipo de servicio *
                <select value={tipoServicio} onChange={(e) => setTipoServicio(e.target.value)}>
                  <option value="Mantención">Mantención</option>
                  <option value="Emergencia">Emergencia</option>
                  <option value="Proyecto">Proyecto</option>
                  <option value="Climatización">Climatización</option>
                </select>
              </label>
              <label>
                Técnico asignado (opcional)
                <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)}>
                  <option value="">Sin asignar por ahora</option>
                  {tecnicos.map((t) => (
                    <option key={t.id_usuario} value={t.id_usuario}>
                      {`${t.first_name || ''} ${t.last_name || ''}`.trim() || t.username} ({t.rut})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vencimiento cuenta por cobrar
                <input
                  type="date"
                  value={fechaVencimiento}
                  onChange={(e) => setFechaVencimiento(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="cot-primary"
                disabled={!!ocupado || Number(presupuesto.precio_venta_neto || 0) <= 0}
              >
                {ocupado === 'aprobar' ? 'Aprobando...' : 'Aprobar y abrir cuenta'}
              </button>
            </form>
          )}
        </aside>
      </div>
    </section>
  );
}