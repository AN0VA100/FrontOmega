import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from './services/apiClient';
import './solicitud-flujo.css';

const items = (data) => (Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []);
const pesos = (n) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

function mensajeError(e) {
  if (e?.response?.status === 401) return 'Tu sesión ha vencido. Inicia sesión nuevamente.';
  if (e?.response?.status === 403) return 'Tu perfil no tiene permiso para realizar esta operación.';
  const d = e?.response?.data;
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') {
    return Object.entries(d)
      .map(
        ([k, v]) =>
          (k === 'non_field_errors' ? '' : `${k}: `) +
          (Array.isArray(v) ? v.join(', ') : String(v))
      )
      .join(' · ');
  }
  return e?.message || 'No se pudo completar la operación.';
}

const etapas = [
  ['Cliente', 'id_cliente'],
  ['Presupuesto', 'id_presupuesto'],
  ['Aprobación', 'aprobado'],
  ['Obra', 'id_obra'],
];

function DialogoConfirmacion({ confirmacion, alCancelar, alConfirmar }) {
  const cancelarRef = useRef(null);
  const confirmarRef = useRef(null);
  const cancelarHandlerRef = useRef(alCancelar);
  cancelarHandlerRef.current = alCancelar;

  useEffect(() => {
    const anterior = document.activeElement;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelarRef.current?.focus();

    function teclado(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelarHandlerRef.current();
      }
      if (event.key === 'Tab') {
        const primero = cancelarRef.current;
        const ultimo = confirmarRef.current;
        if (!primero || !ultimo) return;
        if (event.shiftKey && document.activeElement === primero) {
          event.preventDefault();
          ultimo.focus();
        } else if (!event.shiftKey && document.activeElement === ultimo) {
          event.preventDefault();
          primero.focus();
        }
      }
    }
    document.addEventListener('keydown', teclado);
    return () => {
      document.removeEventListener('keydown', teclado);
      document.body.style.overflow = overflowAnterior;
      anterior?.focus?.();
    };
  }, []);

  return (
    <div
      className="sf-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) alCancelar();
      }}
    >
      <div
        className="sf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sf-dialog-titulo"
        aria-describedby="sf-dialog-descripcion"
      >
        <div className="sf-dialog-icono" aria-hidden="true">
          ✓
        </div>
        <span className="sf-dialog-etiqueta">CONFIRMAR OPERACIÓN</span>
        <h3 id="sf-dialog-titulo">{confirmacion.titulo}</h3>
        <p id="sf-dialog-descripcion">{confirmacion.descripcionVisible}</p>
        <p className="sf-dialog-detalle">{confirmacion.detalle}</p>
        <div className="sf-dialog-acciones">
          <button ref={cancelarRef} type="button" className="btn ghost" onClick={alCancelar}>
            Volver y revisar
          </button>
          <button ref={confirmarRef} type="button" className="btn primary" onClick={alConfirmar}>
            {confirmacion.boton}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SolicitudFlujo({ solicitud, onActualizada, habilitado = false }) {
  const [clientes, setClientes] = useState([]);
  const [cargandoListas, setCargandoListas] = useState(false);
  const [avisoListas, setAvisoListas] = useState('');
  const [modoCliente, setModoCliente] = useState('existente');
  const [clienteExistente, setClienteExistente] = useState('');
  const [rut, setRut] = useState('');
  const [razonSocial, setRazonSocial] = useState(solicitud.empresa || solicitud.nombre || '');
  const [giro, setGiro] = useState('');
  const [monto, setMonto] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [tipoServicio, setTipoServicio] = useState(solicitud.tipo_servicio || '');
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [confirmacion, setConfirmacion] = useState(null);
  const descartada = solicitud.estado === 'Descartada';

  useEffect(() => {
    if (!habilitado) return;
    let activo = true;
    setError('');
    setAviso('');
    setConfirmacion(null);
    setMonto('');
    setConfirmado(false);
    setObservacion('');
    setRut('');
    setGiro('');
    setRazonSocial(solicitud.empresa || solicitud.nombre || '');
    setTipoServicio(solicitud.tipo_servicio || '');
    setClienteExistente('');
    setCargandoListas(true);
    setAvisoListas('');
    apiClient
      .get('obras/clientes/')
      .then((cl) => {
        if (!activo) return;
        setClientes(items(cl.data));
      })
      .catch(() => {
        if (!activo) return;
        setAvisoListas('No se pudo cargar el listado de clientes. Puedes registrar un cliente nuevo.');
      })
      .finally(() => {
        if (activo) setCargandoListas(false);
      });
    return () => {
      activo = false;
    };
  }, [solicitud.id, habilitado]);

  if (!habilitado) {
    return (
      <section className="sf-flow" aria-label="Gestión comercial y trazabilidad">
        <div className="sf-head">
          <div>
            <span className="sf-kicker">GESTIÓN COMERCIAL · V1</span>
            <h3>Conversión comercial desde módulos oficiales</h3>
            <p>
              Para mantener una única lógica de aprobación, reserva de materiales y cuenta por
              cobrar, el alta de cliente, cotización y aprobación de presupuesto se gestionan
              directamente en Clientes y Finanzas.
            </p>
          </div>
          <span className="sf-folio">Folio #{solicitud.id}</span>
        </div>

        {(solicitud.id_cliente || solicitud.id_presupuesto || solicitud.id_obra) && (
          <div className="sf-panel">
            <div className="sf-panel-header">
              <span className="sf-section">ID</span>
              <div>
                <h4>Registros asociados a esta solicitud</h4>
                <p>Trazabilidad actual en el ERP.</p>
              </div>
            </div>
            <div className="sf-summary">
              {solicitud.id_cliente && (
                <span>
                  Cliente: <strong>{solicitud.cliente_nombre || `#${solicitud.id_cliente}`}</strong>
                </span>
              )}
              {solicitud.id_presupuesto && (
                <span>
                  Presupuesto #{solicitud.id_presupuesto}:{' '}
                  <strong>
                    {pesos(solicitud.presupuesto_monto)} ({solicitud.presupuesto_estado})
                  </strong>
                </span>
              )}
              {solicitud.id_obra && (
                <span>
                  Obra #{solicitud.id_obra}: <strong>{solicitud.obra_estado || 'En proceso'}</strong>
                </span>
              )}
            </div>
          </div>
        )}

        <div className="sf-summary" style={{ marginTop: 12 }}>
          <Link className="btn ghost" to="/finance">
            Ir a Clientes y Finanzas
          </Link>
          <Link className="btn ghost" to="/works">
            Ir a Obras y Técnicos
          </Link>
        </div>
      </section>
    );
  }

  async function ejecutar(accion, datos, descripcion) {
    if (ocupado) return;
    setOcupado(accion);
    setError('');
    setAviso('');
    try {
      const { data } = await apiClient.post(`obras/solicitudes/${solicitud.id}/${accion}/`, datos);
      onActualizada(data);
      setAviso(descripcion);
      if (accion === 'cliente') {
        try {
          const r = await apiClient.get('obras/clientes/');
          setClientes(items(r.data));
        } catch {
          /* La acción ya fue guardada. */
        }
      }
      if (accion === 'confirmar-presupuesto') setConfirmado(false);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setOcupado('');
    }
  }

  function vincularCliente(event) {
    event.preventDefault();
    if (modoCliente === 'existente') {
      if (!clienteExistente) {
        setError('Selecciona un cliente registrado.');
        return;
      }
      ejecutar('cliente', { id_cliente: Number(clienteExistente) }, 'Cliente asociado correctamente.');
    } else {
      const rutNormalizado = rut.replace(/\./g, '').trim().toUpperCase();
      if (!/^\d{7,8}-[\dK]$/.test(rutNormalizado)) {
        setError('El RUT debe tener formato 12345678-9.');
        return;
      }
      ejecutar(
        'cliente',
        {
          rut: rutNormalizado,
          razon_social: razonSocial.trim(),
          giro: giro.trim(),
        },
        'Cliente asociado correctamente.'
      );
    }
  }

  function crearPresupuesto(event) {
    event.preventDefault();
    const total = Number(monto);
    if (!Number.isSafeInteger(total) || total <= 0 || total > 2147483647) {
      setError('El presupuesto debe ser un monto válido en pesos, mayor que cero.');
      return;
    }
    setError('');
    setConfirmacion({
      accion: 'presupuesto',
      datos: { monto_total: total },
      mensajeExito: `Presupuesto por ${pesos(total)} creado. Falta la aprobación del cliente.`,
      titulo: 'Crear presupuesto pendiente',
      descripcionVisible: `Registrarás un presupuesto de ${pesos(total)} para la solicitud #${solicitud.id}.`,
      detalle: 'El presupuesto quedará pendiente: todavía no significa que el cliente lo haya aprobado.',
      boton: 'Crear presupuesto',
    });
  }

  function aprobarPresupuesto(event) {
    event.preventDefault();
    if (!confirmado || observacion.trim().length < 8) {
      setError('Confirma la aprobación del cliente y explica por qué medio la comunicó.');
      return;
    }
    setError('');
    setConfirmacion({
      accion: 'confirmar-presupuesto',
      datos: { confirmado_por_cliente: true, observacion: observacion.trim() },
      mensajeExito: 'Aprobación registrada.',
      titulo: 'Registrar aprobación del cliente',
      descripcionVisible: `Marcarás como aprobado el presupuesto #${solicitud.id_presupuesto}.`,
      detalle: 'Esta confirmación debe corresponder a una aceptación real del cliente y quedará registrada.',
      boton: 'Confirmar aprobación',
    });
  }

  function crearObra(event) {
    event.preventDefault();
    if (!tipoServicio.trim()) {
      setError('Indica el tipo de trabajo.');
      return;
    }
    setError('');
    setConfirmacion({
      accion: 'obra',
      datos: {
        tipo_servicio: tipoServicio.trim(),
        id_tecnico: null,
      },
      mensajeExito: 'Obra creada correctamente. Puedes gestionarla desde Obras y Técnicos.',
      titulo: 'Crear obra en proceso',
      descripcionVisible: `Crearás una obra para la solicitud #${solicitud.id} usando su presupuesto aprobado.`,
      detalle: 'Podrás asignar un técnico más adelante desde Obras y Técnicos.',
      boton: 'Crear obra',
    });
  }

  function confirmarOperacion() {
    if (!confirmacion || ocupado) return;
    const pendiente = confirmacion;
    setConfirmacion(null);
    ejecutar(pendiente.accion, pendiente.datos, pendiente.mensajeExito);
  }

  return (
    <section className="sf-flow" aria-label="Conversión de solicitud en obra">
      <div className="sf-head">
        <div>
          <span className="sf-kicker">GESTIÓN COMERCIAL</span>
          <h3>De solicitud a obra</h3>
          <p>Avanza por etapas, sin copiar los datos del cliente ni generar obras duplicadas.</p>
        </div>
        <span className="sf-folio">Folio #{solicitud.id}</span>
      </div>
      <div className="sf-steps" aria-label="Progreso de la solicitud">
        {etapas.map(([titulo, campo], idx) => {
          const completo =
            campo === 'aprobado' ? solicitud.presupuesto_estado === 'Aprobado' : !!solicitud[campo];
          return (
            <div className={`sf-step ${completo ? 'sf-done' : ''}`} key={campo}>
              <span className="sf-num">{completo ? '✓' : idx + 1}</span>
              <span>{titulo}</span>
            </div>
          );
        })}
      </div>
      {descartada && (
        <div className="sf-alert" role="status">
          Esta solicitud está descartada. Cambia su estado desde el seguimiento antes de continuar.
        </div>
      )}
      {avisoListas && <p className="sf-help">{avisoListas}</p>}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <div className="success-banner" role="status">
          {aviso}
        </div>
      )}

      <div className="sf-panel">
        <div className="sf-panel-header">
          <span className="sf-section">01</span>
          <div>
            <h4>Identificar al cliente</h4>
            <p>Vincula un cliente registrado o crea una ficha nueva con su RUT.</p>
          </div>
        </div>
        {solicitud.id_cliente ? (
          <div className="sf-summary">
            <strong>{solicitud.cliente_nombre || `Cliente #${solicitud.id_cliente}`}</strong>
            <span>Ficha #{solicitud.id_cliente} vinculada</span>
            <Link to="/finance">Ver Clientes y Finanzas</Link>
          </div>
        ) : (
          <form onSubmit={vincularCliente}>
            <div className="sf-toggle" role="group" aria-label="Tipo de cliente">
              <button
                type="button"
                className={modoCliente === 'existente' ? 'sf-active' : ''}
                onClick={() => setModoCliente('existente')}
              >
                Cliente existente
              </button>
              <button
                type="button"
                className={modoCliente === 'nuevo' ? 'sf-active' : ''}
                onClick={() => setModoCliente('nuevo')}
              >
                Registrar nuevo
              </button>
            </div>
            {modoCliente === 'existente' ? (
              <div className="form-field">
                <label htmlFor="sf-cliente-existente">Cliente registrado</label>
                <select
                  id="sf-cliente-existente"
                  className="form-control"
                  value={clienteExistente}
                  onChange={(e) => setClienteExistente(e.target.value)}
                  required
                >
                  <option value="">Selecciona un cliente</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.razon_social} ({c.rut})
                    </option>
                  ))}
                </select>
                {!cargandoListas && !clientes.length && (
                  <p className="sf-help">No hay clientes cargados; utiliza «Registrar nuevo».</p>
                )}
              </div>
            ) : (
              <div className="sf-fields">
                <div className="form-field">
                  <label htmlFor="sf-rut">RUT del cliente *</label>
                  <input
                    id="sf-rut"
                    className="form-control"
                    value={rut}
                    onChange={(e) => setRut(e.target.value)}
                    required
                    placeholder="12345678-9"
                    maxLength={12}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="sf-razon">Razón social o nombre *</label>
                  <input
                    id="sf-razon"
                    className="form-control"
                    value={razonSocial}
                    onChange={(e) => setRazonSocial(e.target.value)}
                    required
                    maxLength={200}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="sf-giro">Giro *</label>
                  <input
                    id="sf-giro"
                    className="form-control"
                    value={giro}
                    onChange={(e) => setGiro(e.target.value)}
                    required
                    maxLength={150}
                    placeholder="Ej.: Mantención industrial"
                  />
                </div>
              </div>
            )}
            <button
              className="btn primary"
              type="submit"
              disabled={!!ocupado || descartada || (modoCliente === 'existente' && cargandoListas)}
            >
              {ocupado === 'cliente' ? 'Guardando…' : 'Vincular cliente'}
            </button>
          </form>
        )}
      </div>

      <div className="sf-panel">
        <div className="sf-panel-header">
          <span className="sf-section">02</span>
          <div>
            <h4>Preparar presupuesto</h4>
            <p>El monto se ingresa en pesos chilenos y parte como pendiente.</p>
          </div>
        </div>
        {!solicitud.id_cliente ? (
          <p className="sf-wait">Primero identifica al cliente.</p>
        ) : solicitud.id_presupuesto ? (
          <div className="sf-summary">
            <strong>{pesos(solicitud.presupuesto_monto)}</strong>
            <span>
              Presupuesto #{solicitud.id_presupuesto} · {solicitud.presupuesto_estado}
            </span>
            <Link to="/finance">Ver presupuesto</Link>
          </div>
        ) : (
          <form onSubmit={crearPresupuesto}>
            <div className="form-field">
              <label htmlFor="sf-monto">Monto estimado en CLP *</label>
              <input
                id="sf-monto"
                className="form-control"
                type="number"
                step="1"
                min="1"
                max="2147483647"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="Ej.: 150000"
                required
              />
            </div>
            <p className="sf-help">
              El presupuesto no se considera aceptado hasta registrar la confirmación del cliente.
            </p>
            <button className="btn primary" type="submit" disabled={!!ocupado || descartada}>
              {ocupado === 'presupuesto' ? 'Creando…' : 'Crear presupuesto pendiente'}
            </button>
          </form>
        )}
      </div>

      <div className="sf-panel">
        <div className="sf-panel-header">
          <span className="sf-section">03</span>
          <div>
            <h4>Confirmar aprobación</h4>
            <p>Registra que el cliente aceptó la cotización antes de abrir la obra.</p>
          </div>
        </div>
        {!solicitud.id_presupuesto ? (
          <p className="sf-wait">Primero crea el presupuesto.</p>
        ) : solicitud.presupuesto_estado === 'Aprobado' ? (
          <div className="sf-summary">
            <strong>Presupuesto aprobado</strong>
            <span>La autorización ya quedó registrada.</span>
          </div>
        ) : solicitud.presupuesto_estado === 'Rechazado' ? (
          <p className="sf-wait">El presupuesto fue rechazado. Revísalo desde Clientes y Finanzas.</p>
        ) : (
          <form onSubmit={aprobarPresupuesto}>
            <div className="form-field">
              <label htmlFor="sf-confirmacion">¿Cómo confirmó el cliente? *</label>
              <textarea
                id="sf-confirmacion"
                className="form-control"
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                required
                minLength={8}
                maxLength={500}
                rows={3}
                placeholder="Ej.: Cliente aprobó por correo el 7 de diciembre"
              />
            </div>
            <label className="sf-check">
              <input
                type="checkbox"
                checked={confirmado}
                onChange={(e) => setConfirmado(e.target.checked)}
                required
              />{' '}
              Confirmo que el cliente aprobó efectivamente este presupuesto.
            </label>
            <button
              type="submit"
              className="btn primary"
              disabled={!!ocupado || descartada || !confirmado}
            >
              {ocupado === 'confirmar-presupuesto' ? 'Confirmando…' : 'Registrar aprobación'}
            </button>
          </form>
        )}
      </div>

      <div className="sf-panel">
        <div className="sf-panel-header">
          <span className="sf-section">04</span>
          <div>
            <h4>Crear obra</h4>
            <p>Se vincularán automáticamente el cliente y el presupuesto aprobado.</p>
          </div>
        </div>
        {solicitud.id_obra ? (
          <div className="sf-summary">
            <strong>Obra #{solicitud.id_obra}</strong>
            <span>{solicitud.obra_estado || 'En proceso'}</span>
            <Link to="/works">Abrir Obras y Técnicos</Link>
          </div>
        ) : solicitud.presupuesto_estado !== 'Aprobado' ? (
          <p className="sf-wait">Disponible cuando el presupuesto esté aprobado.</p>
        ) : (
          <form onSubmit={crearObra}>
            <div className="sf-fields">
              <div className="form-field">
                <label htmlFor="sf-tipo">Tipo de trabajo *</label>
                <input
                  id="sf-tipo"
                  className="form-control"
                  value={tipoServicio}
                  onChange={(e) => setTipoServicio(e.target.value)}
                  required
                  maxLength={100}
                />
              </div>
            </div>
            <button type="submit" className="btn primary" disabled={!!ocupado || descartada}>
              {ocupado === 'obra' ? 'Creando…' : 'Crear obra en proceso'}
            </button>
          </form>
        )}
      </div>
      <p className="sf-disclaimer">
        Esta sección registra operaciones reales. Una solicitud no se convierte en obra sin
        aprobación expresa del presupuesto. El estado «Cerrada» corresponde a la gestión de la
        solicitud, no a la finalización de la obra.
      </p>
      {confirmacion && (
        <DialogoConfirmacion
          confirmacion={confirmacion}
          alCancelar={() => setConfirmacion(null)}
          alConfirmar={confirmarOperacion}
        />
      )}
    </section>
  );
}