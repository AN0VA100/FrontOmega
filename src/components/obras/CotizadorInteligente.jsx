import React, { useEffect, useRef, useState } from 'react';
import {
  TIPOS_COTIZACION,
  consultarPresupuesto,
  listarPresupuestos,
  crearPresupuesto,
  actualizarPresupuesto,
  agregarPartida,
  borrarPartida,
  aprobarYCrearObra,
  buscarArticulosActivos,
  buscarTecnicos,
  normalizarLista,
  mensajeApi,
} from '../../services/cotizadorApi';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  MAX_CLP,
  MAX_PRECIO_NETO,
  limpiarTexto,
  parseDecimal,
  parseEntero,
  propsDecimal,
  propsEntero,
} from '../../utils/sanitize';
import './cotizador-inteligente.css';

const EDITORES = ['Administrador General', 'Administración', 'Supervisor de Obras'];
const APROBADORES = ['Administrador General', 'Administración'];

const clp = (n) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const vencimientoDefault = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Redondeo al par más cercano, igual que round() sobre Decimal en el backend.
const dividir = (numerador, divisor) => {
  const base = Math.floor(numerador / divisor);
  const doble = (numerador - base * divisor) * 2;
  if (doble > divisor) return base + 1;
  if (doble < divisor) return base;
  return base % 2 === 0 ? base : base + 1;
};
const subtotal = (p) => dividir(Math.round(Number(p.cantidad) * 100) * p.costo, 100);

const calcSugerido = (costoTotal, margen, imprevistos) => {
  const margenC = Math.round(Number(margen || 0) * 100);
  return margenC < 10000
    ? dividir(costoTotal * (10000 + Math.round(Number(imprevistos || 0) * 100)), 10000 - margenC)
    : 0;
};

// Costo de catálogo: último costo si > 0; si no, precio de lista vigente.
const costoCatalogo = (a) => {
  const ultimo = Number(a?.ultimo_costo || 0);
  if (ultimo > 0) return Math.round(ultimo);
  return Math.round(Number(a?.precio_lista_vigente || 0));
};

const partidaVacia = () => ({
  tipo_item: 'MATERIAL',
  articulo: '',
  descripcion: '',
  cantidad: '1',
  costo: '',
});

const desdeServidor = (d) => ({
  key: `s${d.id}`,
  id: d.id,
  tipo_item: d.tipo_item,
  articulo: d.articulo ?? null,
  descripcion: d.articulo_nombre || d.descripcion,
  cantidad: String(d.cantidad),
  costo: Number(d.costo_unitario_estimado || 0),
});

const mismaPartida = (detalle, p) =>
  detalle.tipo_item === p.tipo_item &&
  (detalle.articulo ?? null) === p.articulo &&
  Number(detalle.cantidad) === Number(p.cantidad) &&
  Number(detalle.costo_unitario_estimado) === p.costo &&
  (p.articulo !== null || detalle.descripcion === p.descripcion);

// Sin respuesta o 5xx: no sabemos si el servidor alcanzó a guardar.
const resultadoIncierto = (e) => !e?.response || e.response.status >= 500;

export default function CotizadorInteligente({
  presupuestoId = null,
  clientes = [],
  estadoExterno,
  onGuardado,
  onAprobado,
}) {
  const sesion = useAuthStore((s) => s.session);
  const rol = sesion?.nombre_rol || sesion?.claims?.nombre_rol || '';

  const idRef = useRef(presupuestoId);
  const secuencia = useRef(0);
  const creacionInciertaRef = useRef(null);
  const partidaInciertaRef = useRef(false);
  const seccionRef = useRef(null);

  const [presupuesto, setPresupuesto] = useState(null);
  const [idCliente, setIdCliente] = useState('');
  const [precioNeto, setPrecioNeto] = useState('0');
  // false = el precio neto sigue en tiempo real al precio sugerido.
  const [precioManual, setPrecioManual] = useState(false);
  const [margen, setMargen] = useState('30');
  const [imprevistos, setImprevistos] = useState('5');
  const [costoHoraTecnico, setCostoHoraTecnico] = useState('15000');
  const [partidas, setPartidas] = useState([]);
  const [porEliminar, setPorEliminar] = useState([]);
  const [sucio, setSucio] = useState(false);
  const [partida, setPartida] = useState(partidaVacia);
  const [editandoKey, setEditandoKey] = useState(null);

  const [articulos, setArticulos] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [tipoServicio, setTipoServicio] = useState('Mantención');
  const [tecnicoId, setTecnicoId] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState(vencimientoDefault);

  const aplicarServidor = (p) => {
    setPresupuesto(p);
    setIdCliente(String(p.id_cliente));
    setPrecioNeto(String(p.precio_venta_neto ?? 0));
    {
      const costo = (p.detalles || []).map(desdeServidor).reduce((t, x) => t + subtotal(x), 0);
      const sug = calcSugerido(
        costo,
        Number(p.margen_objetivo_porcentaje ?? 30),
        Number(p.factor_imprevistos_porcentaje ?? 5)
      );
      setPrecioManual(Number(p.precio_venta_neto || 0) !== sug);
    }
    setMargen(String(Number(p.margen_objetivo_porcentaje ?? 30)));
    setImprevistos(String(Number(p.factor_imprevistos_porcentaje ?? 5)));
    setCostoHoraTecnico(String(Number(p.costo_hora_tecnico ?? 15000)));
    setPartidas((p.detalles || []).map(desdeServidor));
    setPorEliminar([]);
    setSucio(false);
  };

  // El componente se remonta (key) al cambiar de presupuesto.
  useEffect(() => {
    let activo = true;
    Promise.allSettled([
      idRef.current ? consultarPresupuesto(idRef.current) : Promise.resolve(null),
      buscarArticulosActivos(),
      buscarTecnicos(),
    ]).then(([p, a, t]) => {
      if (!activo) return;
      if (p.status === 'rejected') setError(mensajeApi(p.reason));
      else if (p.value) aplicarServidor(p.value);
      if (a.status === 'fulfilled') setArticulos(normalizarLista(a.value));
      else setError(`No se pudo cargar el catálogo: ${mensajeApi(a.reason)}`);
      if (t.status === 'fulfilled') setTecnicos(normalizarLista(t.value));
      setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, []);

  // Aprobado o rechazado desde la tabla mientras el cotizador está abierto.
  useEffect(() => {
    if (estadoExterno && presupuesto && estadoExterno !== presupuesto.estado) {
      consultarPresupuesto(presupuesto.id)
        .then(aplicarServidor)
        .catch((e) => setError(mensajeApi(e)));
    }
  }, [estadoExterno]);

  useEffect(() => {
    if (!cargando && !presupuestoId) seccionRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [cargando]);

  const editable = EDITORES.includes(rol) && (!presupuesto || presupuesto.estado === 'Pendiente');

  const costoTotal = partidas.reduce((total, p) => total + subtotal(p), 0);
  const sugerido = calcSugerido(costoTotal, margen, imprevistos);
  const precioAuto = sugerido <= MAX_PRECIO_NETO ? sugerido : 0;
  const precioTexto = precioManual ? precioNeto : String(precioAuto);
  const precio = Number(precioTexto || 0);
  const utilidad = precio - costoTotal;
  const margenReal = precio > 0 ? (utilidad / precio) * 100 : costoTotal > 0 ? -100 : 0;
  const semaforo = margenReal < 15 ? 'ROJO' : margenReal < 25 ? 'AMARILLO' : 'VERDE';
  const iva = dividir(precio * 19, 100);

  const cambiar = (setter) => (valor) => {
    setter(valor);
    setSucio(true);
  };

  const limpiarFormulario = () => {
    setPartida(partidaVacia());
    setEditandoKey(null);
  };

  const agregar = (event) => {
    event.preventDefault();
    if (!editable || ocupado) return;
    const esMaterial = partida.tipo_item === 'MATERIAL';
    const articulo = esMaterial ? articulos.find((x) => String(x.id) === partida.articulo) : null;
    const cantidad = parseDecimal(partida.cantidad);
    let costo = esMaterial && partida.costo === '' ? 0 : parseEntero(partida.costo);
    const descripcion = esMaterial ? articulo?.nombre : limpiarTexto(partida.descripcion, 255);

    if (esMaterial && !articulo) return setError('Selecciona un artículo.');
    if (!descripcion) return setError('Escribe una descripción.');
    if (cantidad === null) return setError('La cantidad debe ser mayor a 0, con máximo 2 decimales.');
    if (costo === null) return setError('El costo unitario debe ser un entero en pesos (0 o más).');
    // El backend reemplaza un costo 0 en materiales por el último costo registrado.
    if (esMaterial && costo === 0) costo = costoCatalogo(articulo);

    const anterior = partidas.find((p) => p.key === editandoKey);
    const nueva = {
      key: `n${++secuencia.current}-${Date.now()}`,
      id: null,
      tipo_item: partida.tipo_item,
      articulo: articulo ? Number(articulo.id) : null,
      descripcion,
      cantidad: cantidad.toFixed(2),
      costo,
    };
    const lista = anterior
      ? partidas.map((p) => (p.key === anterior.key ? nueva : p))
      : [...partidas, nueva];
    if (lista.reduce((t, p) => t + subtotal(p), 0) > MAX_CLP) {
      return setError('El costo total supera el máximo permitido.');
    }
    // No existe PATCH de partidas: editar equivale a borrar y volver a crear.
    if (anterior?.id) setPorEliminar((ids) => [...ids, anterior.id]);
    setPartidas(lista);
    setSucio(true);
    setError('');
    setAviso('');
    limpiarFormulario();
  };

  const editar = (p) => {
    setEditandoKey(p.key);
    setPartida({
      tipo_item: p.tipo_item,
      articulo: p.articulo ? String(p.articulo) : '',
      descripcion: p.descripcion,
      cantidad: String(Number(p.cantidad)),
      costo: String(p.costo),
    });
  };

  const quitar = (p) => {
    if (p.id) setPorEliminar((ids) => [...ids, p.id]);
    setPartidas((lista) => lista.filter((x) => x.key !== p.key));
    setSucio(true);
    if (editandoKey === p.key) limpiarFormulario();
  };

  // Crea la cabecera una sola vez, incluso si la respuesta anterior se perdió.
  const asegurarCabecera = async (cabecera) => {
    if (!idRef.current && creacionInciertaRef.current) {
      const { antes, enviado } = creacionInciertaRef.current;
      const candidatos = normalizarLista(await listarPresupuestos()).filter(
        (p) =>
          !antes.has(p.id) &&
          p.estado === 'Pendiente' &&
          Number(p.id_cliente) === enviado.id_cliente &&
          Number(p.precio_venta_neto) === enviado.precio_venta_neto &&
          !p.detalles?.length
      );
      if (candidatos.length > 1) {
        throw new Error('Hay varios presupuestos nuevos iguales. Revisa la tabla y abre el correcto.');
      }
      if (candidatos.length === 1) idRef.current = candidatos[0].id;
      creacionInciertaRef.current = null;
    }
    if (idRef.current) {
      await actualizarPresupuesto(idRef.current, cabecera);
      return;
    }
    const antes = new Set(normalizarLista(await listarPresupuestos()).map((p) => p.id));
    try {
      const nuevo = await crearPresupuesto({ ...cabecera, estado: 'Pendiente' });
      idRef.current = nuevo.id;
    } catch (e) {
      if (resultadoIncierto(e)) creacionInciertaRef.current = { antes, enviado: cabecera };
      throw e;
    }
  };

  const guardar = async () => {
    if (!editable || ocupado) return;
    const cliente = parseEntero(idCliente, { min: 1 });
    const neto = parseEntero(precioTexto, { max: MAX_PRECIO_NETO });
    const objetivo = parseDecimal(margen, { min: 0, max: 94.99 });
    const factor = parseDecimal(imprevistos, { min: 0, max: 100 });
    const costoHora = parseEntero(costoHoraTecnico, { min: 0, max: 10000000 });
    if (!cliente) return setError('Selecciona el cliente mandante.');
    if (!partidas.length) return setError('Agrega al menos un ítem al presupuesto.');
    if (neto === null) return setError('Ingresa un precio de venta neto válido en pesos (0 o más).');
    if (costoHora === null) return setError('La tarifa por hora del técnico debe ser un entero en pesos (>= 0).');
    if (objetivo === null || factor === null) {
      return setError('Margen: de 0 a 94,99%. Imprevistos: de 0 a 100%.');
    }
    if (editandoKey || partida.articulo || partida.descripcion.trim()) {
      return setError('Tienes un ítem sin confirmar: agrégalo a la lista o descártalo antes de guardar.');
    }

    setOcupado('guardar');
    setError('');
    setAviso('');
    let lista = [...partidas];
    try {
      await asegurarCabecera({
        id_cliente: cliente,
        precio_venta_neto: neto,
        margen_objetivo_porcentaje: objetivo.toFixed(2),
        factor_imprevistos_porcentaje: factor.toFixed(2),
        costo_hora_tecnico: costoHora,
      });
      const id = idRef.current;

      for (const idPartida of porEliminar) {
        try {
          await borrarPartida(idPartida);
        } catch (e) {
          if (e?.response?.status !== 404) throw e;
        }
        setPorEliminar((ids) => ids.filter((x) => x !== idPartida));
      }

      if (partidaInciertaRef.current) {
        const { detalles = [] } = await consultarPresupuesto(id);
        const usados = new Set([...lista.map((p) => p.id), ...porEliminar]);
        lista = lista.map((p) => {
          const hallado = !p.id && detalles.find((d) => !usados.has(d.id) && mismaPartida(d, p));
          if (!hallado) return p;
          usados.add(hallado.id);
          return { ...p, id: hallado.id };
        });
        setPartidas(lista);
        partidaInciertaRef.current = false;
      }

      for (const p of lista.filter((x) => !x.id)) {
        try {
          const creada = await agregarPartida(id, {
            tipo_item: p.tipo_item,
            cantidad: p.cantidad,
            costo_unitario_estimado: p.costo,
            ...(p.articulo ? { articulo: p.articulo } : { descripcion: p.descripcion }),
          });
          lista = lista.map((x) => (x.key === p.key ? { ...x, id: creada.id } : x));
          setPartidas(lista);
        } catch (e) {
          if (resultadoIncierto(e)) partidaInciertaRef.current = true;
          throw e;
        }
      }

      aplicarServidor(await consultarPresupuesto(id));
      setAviso(`Presupuesto #${id} guardado.`);
    } catch (e) {
      setError(
        idRef.current
          ? `Presupuesto #${idRef.current} guardado solo en parte: ${mensajeApi(e)} Pulsa «Guardar» para completar; no se duplicará lo ya registrado.`
          : mensajeApi(e)
      );
    } finally {
      setOcupado('');
      if (idRef.current) onGuardado?.(idRef.current);
    }
  };

  const aprobar = async (event) => {
    event.preventDefault();
    if (ocupado || sucio || !presupuesto) return;
    if (!window.confirm('¿Aprobar este presupuesto y generar la Obra y Cuenta por Cobrar?')) return;
    setOcupado('aprobar');
    setError('');
    setAviso('');
    try {
      const res = await aprobarYCrearObra(presupuesto.id, {
        tipo_servicio: tipoServicio,
        tecnico_id: tecnicoId ? Number(tecnicoId) : null,
        fecha_vencimiento_cuenta: fechaVencimiento || null,
      });
      aplicarServidor(await consultarPresupuesto(presupuesto.id));
      setAviso('Presupuesto aprobado. Obra y Cuenta por Cobrar generadas.');
      await onAprobado?.(res);
    } catch (e) {
      setError(mensajeApi(e));
    } finally {
      setOcupado('');
    }
  };

  if (cargando) return <p role="status">Cargando cotizador...</p>;
  if (presupuestoId && !presupuesto && !partidas.length && !idCliente) {
    return (
      <div role="alert" className="cot-error">
        {error || 'No se encontró el presupuesto.'}
      </div>
    );
  }

  const numero = presupuesto?.id || idRef.current;
  const clienteListado = clientes.some((c) => String(c.id) === idCliente);

  return (
    <section ref={seccionRef} className="cot-root" aria-label="Cotizador inteligente">
      <header className="cot-header">
        <div>
          <h2>{numero ? `Presupuesto #${numero}` : 'Nuevo presupuesto'}</h2>
          <p>
            Estado: <strong>{presupuesto?.estado || 'Pendiente'}</strong>
            {!editable && ' · Solo lectura'}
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
          <div className="cot-form">
            <label>
              Cliente mandante *
              <select
                value={idCliente}
                disabled={!editable || !!ocupado}
                onChange={(e) => cambiar(setIdCliente)(e.target.value)}
              >
                <option value="">Selecciona un cliente</option>
                {idCliente && !clienteListado && <option value={idCliente}>Cliente #{idCliente}</option>}
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.razon_social} ({c.rut})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h3>Ítems presupuestados</h3>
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
                  <tr key={p.key}>
                    <td>{TIPOS_COTIZACION.find((t) => t.value === p.tipo_item)?.label || p.tipo_item}</td>
                    <td>{p.descripcion}</td>
                    <td>{p.cantidad}</td>
                    <td>{clp(p.costo)}</td>
                    <td>{clp(subtotal(p))}</td>
                    <td>
                      {editable && (
                        <>
                          <button type="button" disabled={!!ocupado} onClick={() => editar(p)}>
                            Editar
                          </button>{' '}
                          <button type="button" disabled={!!ocupado} onClick={() => quitar(p)}>
                            Eliminar
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!partidas.length && <p>No hay ítems todavía.</p>}

          {editable && (
            <form onSubmit={agregar} className="cot-form">
              <h3>{editandoKey ? 'Editar ítem' : 'Agregar ítem'}</h3>
              <label>
                Tipo de ítem
                <select
                  value={partida.tipo_item}
                  onChange={(e) =>
                    setPartida((p) => ({
                      ...p,
                      tipo_item: e.target.value,
                      articulo: '',
                      descripcion: '',
                      costo: '',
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
                  Artículo del catálogo
                  <select
                    value={partida.articulo}
                    onChange={(e) => {
                      const item = articulos.find((x) => String(x.id) === e.target.value);
                      setPartida((p) => ({
                        ...p,
                        articulo: e.target.value,
                        costo: item ? String(costoCatalogo(item)) : '',
                      }));
                    }}
                  >
                    <option value="">Seleccionar artículo</option>
                    {articulos.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.codigo_interno ? `${x.codigo_interno} · ` : ''}
                        {x.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label>
                  Descripción
                  <input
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
                    {...propsDecimal({ onValor: (cantidad) => setPartida((p) => ({ ...p, cantidad })) })}
                    value={partida.cantidad}
                    required
                  />
                </label>
                <label>
                  Costo unitario estimado (CLP)
                  <input
                    {...propsEntero({ onValor: (costo) => setPartida((p) => ({ ...p, costo })) })}
                    value={partida.costo}
                    required={partida.tipo_item !== 'MATERIAL'}
                    placeholder={partida.tipo_item === 'MATERIAL' ? '0 = último costo' : 'Costo en pesos'}
                  />
                </label>
              </div>
              <button className="cot-primary" disabled={!!ocupado}>
                {editandoKey ? 'Actualizar ítem' : 'Agregar a la lista'}
              </button>
              {(editandoKey || partida.articulo || partida.descripcion) && (
                <button type="button" onClick={limpiarFormulario}>
                  Descartar ítem
                </button>
              )}
            </form>
          )}
        </div>

        <aside className="cot-panel">
          <h3>Rentabilidad teórica</h3>
          <p className={`cot-semaforo cot-${semaforo.toLowerCase()}`}>Semáforo: {semaforo}</p>
          <dl>
            <dt>Costo base total</dt>
            <dd>{clp(costoTotal)}</dd>
            <dt>Precio sugerido neto</dt>
            <dd>{clp(sugerido)}</dd>
            <dt>Utilidad neta proyectada</dt>
            <dd>{clp(utilidad)}</dd>
            <dt>Margen estimado</dt>
            <dd>{margenReal.toLocaleString('es-CL', { maximumFractionDigits: 2 })}%</dd>
            <dt>IVA (19%)</dt>
            <dd>{clp(iva)}</dd>
            <dt>Total bruto</dt>
            <dd>{clp(precio + iva)}</dd>
          </dl>

          <div className="cot-form">
            <div className="cot-fields">
              <label>
                Margen objetivo (%)
                <input
                  {...propsDecimal({ max: 94.99, onValor: cambiar(setMargen) })}
                  min={0}
                  value={margen}
                  disabled={!editable || !!ocupado}
                />
              </label>
              <label>
                Imprevistos (%)
                <input
                  {...propsDecimal({ max: 100, onValor: cambiar(setImprevistos) })}
                  min={0}
                  value={imprevistos}
                  disabled={!editable || !!ocupado}
                />
              </label>
            </div>
            <label>
              Tarifa por hora del técnico (CLP)
              <input
                {...propsEntero({ max: 10000000, onValor: cambiar(setCostoHoraTecnico) })}
                value={costoHoraTecnico}
                disabled={!editable || !!ocupado}
              />
            </label>
            <label>
              Precio de venta neto (CLP, sin IVA)
              <input
                {...propsEntero({
                  max: MAX_PRECIO_NETO,
                  onValor: (v) => {
                    setPrecioManual(true);
                    cambiar(setPrecioNeto)(v);
                  },
                })}
                value={precioTexto}
                disabled={!editable || !!ocupado}
              />
            </label>
            {editable && (
              <>
                <button
                  type="button"
                  disabled={!!ocupado || !sugerido || sugerido > MAX_PRECIO_NETO || !precioManual}
                  onClick={() => {
                    setPrecioManual(false);
                    setSucio(true);
                  }}
                >
                  {precioManual ? 'Usar precio sugerido' : 'Precio sincronizado con el sugerido'}
                </button>
                <button type="button" className="cot-primary" disabled={!!ocupado} onClick={guardar}>
                  {ocupado === 'guardar' ? 'Guardando...' : 'Guardar presupuesto'}
                </button>
              </>
            )}
          </div>

          {presupuesto?.estado === 'Pendiente' && APROBADORES.includes(rol) && (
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
              {sucio && <p>Guarda los cambios antes de aprobar.</p>}
              <button
                type="submit"
                className="cot-primary"
                disabled={!!ocupado || sucio || Number(presupuesto.precio_venta_neto || 0) <= 0}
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
