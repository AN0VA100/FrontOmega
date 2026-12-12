import React, { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { getMisObrasActivasLookup } from '../../services/obrasApi';
import { apiClient } from '../../services/apiClient';
import { TIPO_OPERACION } from '../../offline/db';
import {
  generarUUIDv4,
  guardarCatalogosOffline,
  leerCatalogosOffline,
} from '../../offline/syncEngine';
import { useOfflineSync } from '../../offline/useOfflineSync';
import HojaServicioMovil from './HojaServicioMovil';
import SolicitudPresupuestoMovil from './SolicitudPresupuestoMovil';
import TecnicoGastosReal from '../obras/TecnicoGastosReal';
import './mobile-tecnico.css';
import {
  parseDecimal,
  parseHoras,
  propsDecimal,
  propsHoras,
} from '../../utils/sanitize';

const lista = (d) => (Array.isArray(d) ? d : Array.isArray(d?.results) ? d.results : []);

export default function MobileLayout({ back }) {
  const session = useAuthStore((s) => s.session);
  const esTecnico = (session?.nombre_rol || session?.claims?.nombre_rol) === 'Técnico';

  const [vista, setVista] = useState('obra'); // 'obra' | 'material' | 'horas' | 'hoja' | 'gastos' | 'cola'
  const [obras, setObras] = useState([]);
  const [articulos, setArticulos] = useState([]);
  const [obraSeleccionadaId, setObraSeleccionadaId] = useState('');
  const [cargandoCatalogos, setCargandoCatalogos] = useState(true);
  const [mensajeGlobal, setMensajeGlobal] = useState('');
  const [errorGlobal, setErrorGlobal] = useState('');

  // Estados formulario Material (Egreso Cardex)
  const [articuloId, setArticuloId] = useState('');
  const [cantidadMaterial, setCantidadMaterial] = useState('1');
  const [busyMaterial, setBusyMaterial] = useState(false);

  // Estados formulario Horas Trabajadas
  const [cantidadHoras, setCantidadHoras] = useState('2.0');
  const [busyHoras, setBusyHoras] = useState(false);

  const handleSyncExito = useCallback((res) => {
    setMensajeGlobal(
      `Sincronización completada: ${res.enviados} registro(s) enviado(s) al servidor.`
    );
  }, []);

  const {
    isOnline,
    colaItems,
    pendientesCount,
    erroresCount,
    sincronizando,
    sincronizarAhora,
    encolarOperacion,
    eliminarDeCola,
  } = useOfflineSync({ onSyncSuccess: handleSyncExito });

  const cargarDatosTerreno = useCallback(async () => {
    setCargandoCatalogos(true);
    try {
      const [obrasData, artResp] = await Promise.all([
        getMisObrasActivasLookup(),
        apiClient.get('logistica/lookups/articulos-activos/'),
      ]);
      const obrasNorm = lista(obrasData);
      const artNorm = lista(artResp.data);

      setObras(obrasNorm);
      setArticulos(artNorm);
      await guardarCatalogosOffline({ obras: obrasNorm, articulos: artNorm });

      setObraSeleccionadaId((prev) =>
        prev && obrasNorm.some((o) => String(o.id) === String(prev))
          ? prev
          : obrasNorm[0]?.id
          ? String(obrasNorm[0].id)
          : ''
      );
      setArticuloId((prev) =>
        prev && artNorm.some((a) => String(a.id) === String(prev))
          ? prev
          : artNorm[0]?.id
          ? String(artNorm[0].id)
          : ''
      );
    } catch {
      // Fallback automático a IndexedDB cuando el técnico está dentro de una cámara frigorífica
      const offline = await leerCatalogosOffline();
      setObras(offline.obras);
      setArticulos(offline.articulos);
      if (offline.obras[0]) setObraSeleccionadaId(String(offline.obras[0].id));
      if (offline.articulos[0]) setArticuloId(String(offline.articulos[0].id));
    } finally {
      setCargandoCatalogos(false);
    }
  }, []);

  useEffect(() => {
    cargarDatosTerreno();
  }, [cargarDatosTerreno]);

  const obraActual =
    obras.find((o) => String(o.id) === String(obraSeleccionadaId)) || obras[0] || null;

  async function registrarEgresoMaterial(e) {
    e.preventDefault();
    if (!obraActual || busyMaterial) return;
    setErrorGlobal('');
    setMensajeGlobal('');

    const art = articulos.find((a) => String(a.id) === String(articuloId));
    const qty = parseDecimal(cantidadMaterial);
    if (!art || qty === null) {
      setErrorGlobal('Selecciona un material y una cantidad mayor a 0 (máximo 2 decimales).');
      return;
    }
    if (qty > Number(art.stock_disponible)) {
      setErrorGlobal(`Stock insuficiente. Disponible: ${art.stock_disponible} ${art.unidad_medida}.`);
      return;
    }

    setBusyMaterial(true);
    try {
      const clientUuid = generarUUIDv4();
      const payload = {
        id_articulo: Number(art.id),
        id_obra: Number(obraActual.id),
        tipo_movimiento: 'Egreso',
        cantidad: qty.toFixed(2),
        precio_unitario: Number(art.ultimo_costo || 0),
        client_uuid: clientUuid,
      };

      const res = await encolarOperacion({
        tipo: TIPO_OPERACION.EGRESO_MATERIAL,
        obraId: obraActual.id,
        resumen: `Egreso: ${qty} ${art.unidad_medida} de ${art.nombre} (${obraActual.label})`,
        payload,
      });

      setCantidadMaterial('1');
      setVista('obra');
      setMensajeGlobal(
        res.sincronizado
          ? `Egreso de ${qty} ${art.unidad_medida} de ${art.nombre} descontado del Cardex.`
          : `Sin conexión: Egreso guardado localmente (UUID ${clientUuid.slice(0, 8)}). Se sincronizará al volver la señal.`
      );
    } catch (err) {
      setErrorGlobal(err.message || 'No se pudo registrar el egreso de material.');
    } finally {
      setBusyMaterial(false);
    }
  }

  async function registrarHoras(e) {
    e.preventDefault();
    if (!obraActual || busyHoras) return;
    setErrorGlobal('');
    setMensajeGlobal('');

    const horas = parseHoras(cantidadHoras);
    const idTecnico = Number(session?.id_usuario);

    if (!idTecnico) {
      setErrorGlobal('No se identificó el ID de técnico en la sesión actual.');
      return;
    }
    if (horas === null) {
      setErrorGlobal('Ingresa una cantidad de horas válida (entre 0.1 y 24).');
      return;
    }

    setBusyHoras(true);
    try {
      const payload = {
        id_obra: Number(obraActual.id),
        id_tecnico: idTecnico,
        cantidad_horas: horas.toFixed(2),
        // costo_hora lo resuelve el servidor desde la tarifa de la obra.
        client_uuid: generarUUIDv4(),
      };

      const res = await encolarOperacion({
        tipo: TIPO_OPERACION.HORAS_TRABAJADAS,
        obraId: obraActual.id,
        resumen: `Horas: ${horas} hrs en ${obraActual.label}`,
        payload,
      });

      setVista('obra');
      setMensajeGlobal(
        res.sincronizado
          ? `${horas} horas imputadas correctamente a ${obraActual.label}.`
          : `Sin conexión: ${horas} horas guardadas en cola offline.`
      );
    } catch (err) {
      setErrorGlobal(err.message || 'No se pudieron registrar las horas.');
    } finally {
      setBusyHoras(false);
    }
  }

  return (
    <div className="mob-app">
      {/* Cabecera Mobile-First de alto contraste */}
      <header className="mob-header">
        <div className="mob-header-row">
          <div className="mob-brand">
            <strong>OMEGA TERRENO · FYAG</strong>
            <span>Técnico: {session?.username || 'Operador'}</span>
          </div>
          <button type="button" className="mob-btn-secondary" onClick={back}>
            Salir
          </button>
        </div>

        <div className={`mob-status-bar ${isOnline ? 'online' : 'offline'}`} role="status">
          <span>
            {isOnline
              ? '● CONECTADO (Sincronización automática activa)'
              : '▲ SIN CONEXIÓN (Modo cámara frigorífica / IndexedDB)'}
          </span>
          {(pendientesCount > 0 || erroresCount > 0) && (
            <button
              type="button"
              className="mob-chip"
              style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
              disabled={!isOnline || sincronizando}
              onClick={() => sincronizarAhora(true)}
            >
              {sincronizando ? 'Enviando…' : `Sincronizar (${pendientesCount + erroresCount})`}
            </button>
          )}
        </div>
      </header>

      <main className="mob-body">
        {mensajeGlobal && (
          <div className="mob-alert ok" role="status">
            {mensajeGlobal}
          </div>
        )}
        {errorGlobal && (
          <div className="mob-alert error" role="alert">
            {errorGlobal}
          </div>
        )}

        {/* VISTA 1: MI OBRA ACTUAL */}
        {vista === 'obra' && (
          <>
            <div className="mob-card-dark">
              <span className="mob-kicker">MI OBRA ACTUAL</span>
              {cargandoCatalogos ? (
                <h2 className="mob-title">Cargando obras asignadas…</h2>
              ) : obras.length > 0 ? (
                <>
                  <label htmlFor="mob-obra-select" style={{ display: 'block', fontSize: 13, marginBottom: 6, color: '#b4d6fa', fontWeight: 700 }}>
                    Obra activa seleccionada ({obras.length} asignadas):
                  </label>
                  <select
                    id="mob-obra-select"
                    className="mob-select"
                    value={obraActual?.id || ''}
                    onChange={(e) => {
                      setObraSeleccionadaId(e.target.value);
                      setErrorGlobal('');
                      setMensajeGlobal('');
                    }}
                  >
                    {obras.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  {obraActual && (
                    <div style={{ marginTop: 14 }}>
                      <h2 className="mob-title">{obraActual.cliente}</h2>
                      <p className="mob-subtitle">
                        Servicio: <strong>{obraActual.tipo_servicio}</strong> · Folio #{obraActual.id}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <h2 className="mob-title">Sin obras activas asignadas</h2>
                  <p className="mob-subtitle">
                    Solicita al Supervisor de Obras la asignación de una orden de trabajo en curso.
                  </p>
                </>
              )}
            </div>

            {/* Botones de Acción Masivos */}
            <div className="mob-massive-actions">
              <button
                type="button"
                className="mob-action-btn material"
                disabled={!obraActual}
                onClick={() => {
                  setErrorGlobal('');
                  setVista('material');
                }}
              >
                <span className="mob-action-icon" aria-hidden="true">📦</span>
                <span className="mob-action-text">
                  <strong>Agregar Material</strong>
                  <small>Registrar egreso desde bodega / camioneta (Cardex)</small>
                </span>
                <span style={{ fontSize: 24 }}>→</span>
              </button>

              <button
                type="button"
                className="mob-action-btn horas"
                disabled={!obraActual}
                onClick={() => {
                  setErrorGlobal('');
                  setVista('horas');
                }}
              >
                <span className="mob-action-icon" aria-hidden="true">⏱</span>
                <span className="mob-action-text">
                  <strong>Registrar Horas</strong>
                  <small>Imputar horas técnicas trabajadas en la obra</small>
                </span>
                <span style={{ fontSize: 24 }}>→</span>
              </button>

              <button
                type="button"
                className="mob-action-btn cierre"
                disabled={!obraActual}
                onClick={() => {
                  setErrorGlobal('');
                  setVista('hoja');
                }}
              >
                <span className="mob-action-icon" aria-hidden="true">✍</span>
                <span className="mob-action-text">
                  <strong>Cerrar Hoja de Servicio</strong>
                  <small>Capturar foto con cámara y firma táctil del cliente</small>
                </span>
                <span style={{ fontSize: 24 }}>→</span>
              </button>

              <button
                type="button"
                className="mob-action-btn horas"
                disabled={!obraActual}
                onClick={() => {
                  setErrorGlobal('');
                  setVista('presupuesto');
                }}
              >
                <span className="mob-action-icon" aria-hidden="true">📝</span>
                <span className="mob-action-text">
                  <strong>Solicitar Presupuesto</strong>
                  <small>Avisar a oficina de un trabajo adicional</small>
                </span>
                <span style={{ fontSize: 24 }}>→</span>
              </button>

              <button
                type="button"
                className="mob-action-btn gastos"
                onClick={() => setVista('gastos')}
              >
                <span className="mob-action-icon" aria-hidden="true">🧾</span>
                <span className="mob-action-text">
                  <strong>Rendir Gastos Operacionales</strong>
                  <small>Viáticos, peajes, fletes y comprobantes</small>
                </span>
                <span style={{ fontSize: 22 }}>→</span>
              </button>
            </div>
          </>
        )}

        {/* VISTA 2: AGREGAR MATERIAL (EGRESO CARDEX IDEMPOTENTE) */}
        {vista === 'material' && obraActual && (
          <div className="mob-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span className="mob-kicker">EGRESO DE INVENTARIO</span>
              <button type="button" className="mob-btn-secondary" onClick={() => setVista('obra')}>
                ← Volver
              </button>
            </div>
            <h2 className="mob-title">Agregar Material</h2>
            <p className="mob-subtitle" style={{ marginBottom: 16 }}>
              Obra: <strong>{obraActual.label}</strong>
            </p>

            <form onSubmit={registrarEgresoMaterial}>
              <div className="mob-field">
                <label className="mob-label" htmlFor="mob-art-select">
                  Artículo / Repuesto *
                </label>
                <select
                  id="mob-art-select"
                  className="mob-select"
                  value={articuloId}
                  onChange={(e) => setArticuloId(e.target.value)}
                  required
                >
                  <option value="">Selecciona un artículo</option>
                  {articulos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.codigo_interno} · {a.nombre} ({a.stock_disponible} {a.unidad_medida})
                    </option>
                  ))}
                </select>
              </div>

              <div className="mob-field">
                <label className="mob-label" htmlFor="mob-art-qty">
                  Cantidad utilizada *
                </label>
                <input
                  id="mob-art-qty"
                  {...propsDecimal({ onValor: setCantidadMaterial })}
                  className="mob-input"
                  value={cantidadMaterial}
                  required
                />
                <div className="mob-quick-chips">
                  {['1', '2', '5', '10'].map((val) => (
                    <button
                      key={val}
                      type="button"
                      className="mob-chip"
                      onClick={() => setCantidadMaterial(val)}
                    >
                      +{val}
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="mob-btn-submit" disabled={busyMaterial}>
                {busyMaterial
                  ? 'Registrando…'
                  : isOnline
                  ? '✓ Registrar Egreso de Material'
                  : '💾 Guardar Egreso Offline'}
              </button>
            </form>
          </div>
        )}

        {/* VISTA 3: REGISTRAR HORAS */}
        {vista === 'horas' && obraActual && (
          <div className="mob-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span className="mob-kicker">MANO DE OBRA</span>
              <button type="button" className="mob-btn-secondary" onClick={() => setVista('obra')}>
                ← Volver
              </button>
            </div>
            <h2 className="mob-title">Registrar Horas</h2>
            <p className="mob-subtitle" style={{ marginBottom: 16 }}>
              Obra: <strong>{obraActual.label}</strong>
            </p>

            <form onSubmit={registrarHoras}>
              <div className="mob-field">
                <label className="mob-label" htmlFor="mob-horas-qty">
                  Cantidad de horas trabajadas *
                </label>
                <input
                  id="mob-horas-qty"
                  {...propsHoras({ onValor: setCantidadHoras })}
                  className="mob-input"
                  value={cantidadHoras}
                  required
                />
                <div className="mob-quick-chips">
                  {['1.0', '2.0', '4.0', '8.0'].map((h) => (
                    <button
                      key={h}
                      type="button"
                      className="mob-chip"
                      onClick={() => setCantidadHoras(h)}
                    >
                      {h} hrs
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="mob-btn-submit verde" disabled={busyHoras}>
                {busyHoras
                  ? 'Guardando…'
                  : isOnline
                  ? '✓ Guardar Horas Trabajadas'
                  : '💾 Guardar Horas Offline'}
              </button>
            </form>
          </div>
        )}

        {/* VISTA 4: HOJA DE SERVICIO (CÁMARA + FIRMA CANVAS) */}
        {vista === 'hoja' && obraActual && (
          <HojaServicioMovil
            obra={obraActual}
            isOnline={isOnline}
            encolarOperacion={encolarOperacion}
            onVolver={() => setVista('obra')}
            onExito={(msg) => {
              setMensajeGlobal(msg);
              setVista('obra');
            }}
          />
        )}

        {vista === 'presupuesto' && obraActual && (
          <SolicitudPresupuestoMovil
            obra={obraActual}
            isOnline={isOnline}
            encolarOperacion={encolarOperacion}
            onVolver={() => setVista('obra')}
            onExito={(msg) => {
              setMensajeGlobal(msg);
              setVista('obra');
            }}
          />
        )}

        {/* VISTA 5: RENDICIÓN DE GASTOS EXISTENTE */}
        {vista === 'gastos' && (
          <div className="mob-card">
            <div style={{ marginBottom: 12 }}>
              <button type="button" className="mob-btn-secondary" onClick={() => setVista('obra')}>
                ← Volver a Mi Obra Actual
              </button>
            </div>
            <TecnicoGastosReal back={() => setVista('obra')} />
          </div>
        )}

        {/* VISTA 6: COLA OFFLINE (INDEXEDDB) */}
        {vista === 'cola' && (
          <div className="mob-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <span className="mob-kicker">INDEXEDDB · SYNC QUEUE</span>
                <h2 className="mob-title" style={{ marginBottom: 0 }}>Cola Offline</h2>
              </div>
              <button
                type="button"
                className="mob-btn-secondary"
                disabled={!isOnline || sincronizando || colaItems.length === 0}
                onClick={() => sincronizarAhora(true)}
              >
                {sincronizando ? 'Sincronizando…' : 'Forzar envío'}
              </button>
            </div>

            {colaItems.length === 0 ? (
              <p className="mob-subtitle">
                No hay operaciones pendientes. Todos tus registros están sincronizados con Django.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
                {colaItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      border: '2px solid #cbd5e1',
                      borderRadius: 12,
                      padding: 12,
                      background: item.estado === 'ERROR' ? '#fef2f2' : '#f8fafc',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong>{item.resumen}</strong>
                      <span style={{ fontWeight: 900, fontSize: 12 }}>{item.estado}</span>
                    </div>
                    <small style={{ display: 'block', color: '#475569', marginTop: 4 }}>
                      UUID: {item.client_uuid}
                    </small>
                    {item.ultimo_error && (
                      <p style={{ color: '#b91c1c', fontSize: 13, fontWeight: 700, margin: '6px 0 0' }}>
                        {item.ultimo_error}
                      </p>
                    )}
                    {item.estado === 'ERROR' && (
                      <button
                        type="button"
                        className="mob-btn-secondary"
                        style={{ marginTop: 8, minHeight: 38, fontSize: 13 }}
                        onClick={() => eliminarDeCola(item.id)}
                      >
                        Descartar registro fallido
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Navegación inferior táctil fija */}
      <nav className="mob-bottom-nav" aria-label="Navegación portal móvil técnico">
        <button
          type="button"
          className={vista === 'obra' || vista === 'material' || vista === 'horas' || vista === 'hoja' || vista === 'presupuesto' ? 'active' : ''}
          onClick={() => setVista('obra')}
        >
          <span style={{ fontSize: 20 }}>🔧</span>
          <span>Mi Obra</span>
        </button>

        <button
          type="button"
          className={vista === 'gastos' ? 'active' : ''}
          onClick={() => setVista('gastos')}
        >
          <span style={{ fontSize: 20 }}>🧾</span>
          <span>Gastos</span>
        </button>

        <button
          type="button"
          className={vista === 'cola' ? 'active' : ''}
          onClick={() => setVista('cola')}
        >
          <span style={{ fontSize: 20 }}>🔄</span>
          <span>
            Cola Offline
            {pendientesCount + erroresCount > 0 && (
              <span className="mob-badge">{pendientesCount + erroresCount}</span>
            )}
          </span>
        </button>
      </nav>
    </div>
  );
}