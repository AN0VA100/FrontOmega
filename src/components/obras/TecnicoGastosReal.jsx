import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getObras } from '../../services/obrasApi';
import { consultarGastosObra, rendirGastoObra } from '../../services/rentabilidadObrasApi';
import { useAuthStore } from '../../stores/useAuthStore';
import './tecnico-gastos-real.css';
import ComprobanteInput from './ComprobanteInput';
import ComprobanteAcciones from './ComprobanteAcciones';

const CATEGORIAS = [
  ['VIATICO', 'Viáticos y alimentación'],
  ['FLETE', 'Flete y transporte'],
  ['ARRIENDO', 'Arriendo de equipos'],
  ['SUBCONTRATO', 'Subcontratación'],
  ['OTRO', 'Otro gasto directo'],
];

const ETIQUETA_ESTADO = {
  PENDIENTE: 'Pendiente de revisión',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
};

const fechaLocal = () => {
  const ahora = new Date();
  const n = (x) => String(x).padStart(2, '0');
  return `${ahora.getFullYear()}-${n(ahora.getMonth() + 1)}-${n(ahora.getDate())}`;
};

const formInicial = () => ({
  categoria: 'FLETE',
  descripcion: '',
  monto: '',
  fecha_gasto: fechaLocal(),
  numero_documento: '',
  ruta_comprobante: '',
});

const pesos = (importe) =>
  '$' + Number(importe || 0).toLocaleString('es-CL', { maximumFractionDigits: 0 });

const listaApi = (value) =>
  Array.isArray(value) ? value : Array.isArray(value?.results) ? value.results : [];

function descripcionError(error) {
  const datos = error?.response?.data;
  if (typeof datos?.detail === 'string') return datos.detail;
  if (datos && typeof datos === 'object') {
    const principal = Object.entries(datos)[0];
    if (principal) {
      return `${principal[0]}: ${Array.isArray(principal[1]) ? principal[1].join(', ') : String(principal[1])}`;
    }
  }
  if (error?.response?.status === 403) {
    return 'No tienes permiso para registrar gastos en esa obra.';
  }
  return error?.message || 'No se pudo completar la solicitud.';
}

export default function TecnicoGastosReal({ back }) {
  const usuario = useAuthStore((s) => s.session);
  const rolActual = usuario?.nombre_rol || usuario?.claims?.nombre_rol;
  const userId = usuario?.id_usuario ?? usuario?.claims?.user_id;

  const [obras, setObras] = useState([]);
  const [obraId, setObraId] = useState('');
  const [gastos, setGastos] = useState([]);
  const [formulario, setFormulario] = useState(formInicial);
  const [cargandoObras, setCargandoObras] = useState(true);
  const [cargandoGastos, setCargandoGastos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const secuenciaLectura = useRef(0);
  const yaEnviado = useRef(false);

  const cargarObras = useCallback(async () => {
    setCargandoObras(true);
    setMensaje(null);
    try {
      const respuesta = await getObras();
      const items = listaApi(respuesta);
      const esTecnico = rolActual === 'Técnico';
      const asignadas =
        esTecnico && userId != null
          ? items.filter((obra) => String(obra.id_tecnico) === String(userId))
          : items;
      setObras(asignadas);
      setObraId((anterior) =>
        asignadas.some((o) => String(o.id) === String(anterior))
          ? anterior
          : asignadas[0]
            ? String(asignadas[0].id)
            : ''
      );
    } catch (error) {
      setObras([]);
      setObraId('');
      setMensaje({ tipo: 'error', texto: descripcionError(error) });
    } finally {
      setCargandoObras(false);
    }
  }, [rolActual, userId]);

  useEffect(() => {
    cargarObras();
  }, [cargarObras]);

  const cargarGastos = useCallback(async (id) => {
    const clave = ++secuenciaLectura.current;
    if (!id) {
      setGastos([]);
      setCargandoGastos(false);
      return;
    }
    setCargandoGastos(true);
    try {
      const respuesta = await consultarGastosObra(id);
      if (clave === secuenciaLectura.current) setGastos(listaApi(respuesta));
    } catch (error) {
      if (clave === secuenciaLectura.current) {
        setGastos([]);
        setMensaje({ tipo: 'error', texto: descripcionError(error) });
      }
    } finally {
      if (clave === secuenciaLectura.current) setCargandoGastos(false);
    }
  }, []);

  useEffect(() => {
    setMensaje(null);
    setGastos([]);
    cargarGastos(obraId);
    return () => {
      secuenciaLectura.current += 1;
    };
  }, [obraId, cargarGastos]);

  const cambiarCampo = (campo, valor) => {
    setFormulario((f) => ({ ...f, [campo]: valor }));
    if (mensaje?.tipo === 'error') setMensaje(null);
  };

  const obraActual = obras.find((obra) => String(obra.id) === String(obraId));
  const cancelada = obraActual?.estado === 'Cancelada';
  const pendientes = gastos.filter((g) => g.estado_aprobacion === 'PENDIENTE').length;

  async function enviar(evento) {
    evento.preventDefault();
    if (yaEnviado.current || !obraActual || cancelada) return;
    const monto = Number(formulario.monto);
    if (!Number.isSafeInteger(monto) || monto <= 0) {
      setMensaje({ tipo: 'error', texto: 'El monto debe ser un número entero positivo en pesos.' });
      return;
    }
    if (formulario.descripcion.trim().length < 3 || !formulario.fecha_gasto) {
      setMensaje({ tipo: 'error', texto: 'Completa la descripción y la fecha del gasto.' });
      return;
    }

    const payload = {
      categoria: formulario.categoria,
      descripcion: formulario.descripcion.trim(),
      monto,
      fecha_gasto: formulario.fecha_gasto,
      numero_documento: formulario.numero_documento.trim() || null,
      ruta_comprobante: formulario.ruta_comprobante.trim() || null,
    };

    yaEnviado.current = true;
    setEnviando(true);
    setMensaje(null);
    try {
      await rendirGastoObra(obraId, payload);
      setFormulario(formInicial());
      await cargarGastos(obraId);
      setMensaje({
        tipo: 'ok',
        texto: 'Gasto enviado. Quedó pendiente de aprobación por Administración.',
      });
    } catch (error) {
      setMensaje({ tipo: 'error', texto: descripcionError(error) });
    } finally {
      yaEnviado.current = false;
      setEnviando(false);
    }
  }

  return (
    <main className="tg-page">
      <header className="tg-header">
        <div>
          <span className="tg-eyebrow">Omega FYAG · Operación real</span>
          <h1>Mis gastos de obra</h1>
          <p>Registra gastos desde el celular. Administración los revisará antes de sumarlos al costo.</p>
        </div>
        <button type="button" className="tg-button tg-secondary" onClick={back}>
          Salir de esta vista
        </button>
      </header>

      <section className="tg-card" aria-label="Seleccionar obra">
        <div className="tg-heading">
          <h2>1. Selecciona tu obra</h2>
          <button
            type="button"
            className="tg-link"
            onClick={cargarObras}
            disabled={cargandoObras}
          >
            Actualizar obras
          </button>
        </div>
        {cargandoObras ? (
          <p role="status">Cargando obras…</p>
        ) : obras.length === 0 ? (
          <p>No hay obras asignadas a tu cuenta. Consulta con el supervisor.</p>
        ) : (
          <>
            <label htmlFor="tg-obra">Obra asignada</label>
            <select id="tg-obra" value={obraId} onChange={(e) => setObraId(e.target.value)}>
              {obras.map((obra) => (
                <option key={obra.id} value={obra.id}>
                  #{obra.id} · {obra.tipo_servicio} · {obra.estado}
                </option>
              ))}
            </select>
            {obraActual && (
              <p className="tg-subtle">
                Estado actual: <strong>{obraActual.estado}</strong>
              </p>
            )}
          </>
        )}
      </section>

      {mensaje && (
        <div role={mensaje.tipo === 'error' ? 'alert' : 'status'} className={`tg-message tg-${mensaje.tipo}`}>
          {mensaje.texto}
        </div>
      )}

      {obraActual && (
        <>
          <section className="tg-card" aria-label="Registrar gasto">
            <h2>2. Rinde un gasto</h2>
            {cancelada && (
              <div className="tg-message tg-error">
                Esta obra está cancelada. No permite registrar gastos nuevos.
              </div>
            )}
            <form onSubmit={enviar} className="tg-form">
              <label htmlFor="tg-categoria">Tipo de gasto</label>
              <select
                id="tg-categoria"
                value={formulario.categoria}
                onChange={(e) => cambiarCampo('categoria', e.target.value)}
                disabled={enviando || cancelada}
              >
                {CATEGORIAS.map(([valor, nombre]) => (
                  <option key={valor} value={valor}>
                    {nombre}
                  </option>
                ))}
              </select>
              <label htmlFor="tg-descripcion">¿En qué gastaste?</label>
              <textarea
                id="tg-descripcion"
                rows={3}
                required
                minLength={3}
                maxLength={255}
                placeholder="Ej.: traslado de repuestos a la obra"
                value={formulario.descripcion}
                onChange={(e) => cambiarCampo('descripcion', e.target.value)}
                disabled={enviando || cancelada}
              />
              <div className="tg-two">
                <div>
                  <label htmlFor="tg-monto">Monto en pesos (CLP)</label>
                  <input
                    id="tg-monto"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    required
                    placeholder="Ej.: 8000"
                    value={formulario.monto}
                    onChange={(e) => cambiarCampo('monto', e.target.value)}
                    disabled={enviando || cancelada}
                  />
                </div>
                <div>
                  <label htmlFor="tg-fecha">Fecha del gasto</label>
                  <input
                    id="tg-fecha"
                    type="date"
                    required
                    value={formulario.fecha_gasto}
                    onChange={(e) => cambiarCampo('fecha_gasto', e.target.value)}
                    disabled={enviando || cancelada}
                  />
                </div>
              </div>
              <details className="tg-extra">
                <summary>Agregar comprobante (opcional)</summary>
                <label htmlFor="tg-referencia">N.º de boleta o referencia</label>
                <input
                  id="tg-referencia"
                  maxLength={50}
                  placeholder="Ej.: boleta 1234"
                  value={formulario.numero_documento}
                  onChange={(e) => cambiarCampo('numero_documento', e.target.value)}
                  disabled={enviando || cancelada}
                />
                <ComprobanteInput
                  value={formulario.ruta_comprobante}
                  onChange={(val) => cambiarCampo('ruta_comprobante', val)}
                  disabled={enviando || cancelada}
                />
              </details>
              <button className="tg-button tg-primary" type="submit" disabled={enviando || cancelada}>
                {enviando ? 'Registrando gasto…' : 'Registrar gasto pendiente'}
              </button>
            </form>
          </section>

          <section className="tg-card" aria-label="Mis rendiciones">
            <div className="tg-heading">
              <h2>3. Mis rendiciones</h2>
              <button
                type="button"
                className="tg-link"
                onClick={() => cargarGastos(obraId)}
                disabled={cargandoGastos}
              >
                Actualizar
              </button>
            </div>
            <p className="tg-subtle">
              {pendientes} pendiente(s) de aprobación. Los gastos aprobados ya quedan contabilizados en la obra.
            </p>
            {cargandoGastos ? (
              <p role="status">Cargando rendiciones…</p>
            ) : gastos.length === 0 ? (
              <p>Aún no has rendido gastos para esta obra.</p>
            ) : (
              <ul className="tg-items">
                {gastos.map((gasto) => (
                  <li key={gasto.id}>
                    <div className="tg-item-top">
                      <strong>{pesos(gasto.monto)}</strong>
                      <span className={`tg-chip tg-chip-${gasto.estado_aprobacion.toLowerCase()}`}>
                        {ETIQUETA_ESTADO[gasto.estado_aprobacion] || gasto.estado_aprobacion}
                      </span>
                    </div>
                    <p>{gasto.descripcion}</p>
                    <small>
                      {CATEGORIAS.find((c) => c[0] === gasto.categoria)?.[1] || gasto.categoria} ·{' '}
                      {gasto.fecha_gasto}
                    </small>
                    <ComprobanteAcciones
                      gasto={gasto}
                      onError={(texto) => setMensaje({ tipo: 'error', texto })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <p className="tg-footer">Vista operativa. No muestra rentabilidad, márgenes ni saldos de clientes.</p>
    </main>
  );
}