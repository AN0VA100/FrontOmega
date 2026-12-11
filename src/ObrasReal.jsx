import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Stat } from "./ui";
import { money } from "./data";
import ObrasOperaciones from "./ObrasOperaciones";
import "./obras-pestanas-fase6a.css";
import PanelRentabilidadObra from "./components/obras/PanelRentabilidadObra";
import { useAuthStore } from "./stores/useAuthStore";
import {
  getObras,
  createObra,
  updateObra,
  getClientesParaObras,
  getTecnicosParaObras,
  getPresupuestosParaObras,
} from "./services/obrasApi";
import { mensajeErrorHttp } from "./utils/httpErrors";
import { limpiarTexto, parseEntero, propsEntero } from "./utils/sanitize";

const ESTADOS = ["En proceso", "Suspendida", "Finalizada", "Cancelada"];
const ROLES_EDITOR = ["Administrador General", "Administración", "Supervisor de Obras"];

function getLista(respuesta) {
  if (Array.isArray(respuesta)) return { items: respuesta, total: respuesta.length };
  if (Array.isArray(respuesta?.results)) {
    return { items: respuesta.results, total: Number(respuesta.count ?? respuesta.results.length) };
  }
  throw new Error("No fue posible interpretar la información recibida.");
}

const mensajeError = (error) => mensajeErrorHttp(error);

function textoFecha(fecha) {
  if (!fecha) return "—";
  const partes = String(fecha).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : String(fecha);
}

function estadoClase(estado) {
  if (estado === "Finalizada") return "green";
  if (estado === "Suspendida") return "orange";
  if (estado === "Cancelada") return "red";
  return "blue";
}

export default function ObrasReal() {
  const navigate = useNavigate();
  const sesion = useAuthStore((s) => s.session);
  const rolActual = sesion?.nombre_rol || sesion?.claims?.nombre_rol || "";
  const puedeEditar = ROLES_EDITOR.includes(rolActual);

  const [obras, setObras] = useState(null);
  const [clientes, setClientes] = useState(null);
  const [tecnicos, setTecnicos] = useState(null);
  const [presupuestos, setPresupuestos] = useState(null);
  const [erroresCarga, setErroresCarga] = useState({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [formError, setFormError] = useState("");
  const [aviso, setAviso] = useState("");
  const [mostrarNuevo, setMostrarNuevo] = useState(false);
  const [clienteNuevo, setClienteNuevo] = useState("");
  const [obraSeleccionadaId, setObraSeleccionadaId] = useState(null);
  const [costoHoraEdicion, setCostoHoraEdicion] = useState("");
  const [tecnicoEdicion, setTecnicoEdicion] = useState("");
  const [estadoDestino, setEstadoDestino] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todos");
  const [pestanaDetalle, setPestanaDetalle] = useState("resumen");

  const cargarTodo = useCallback(async () => {
    setCargando(true);
    const peticiones = [
      ["Obras", getObras, setObras],
      ["Clientes", getClientesParaObras, setClientes],
      ["Técnicos", getTecnicosParaObras, setTecnicos],
      ["Presupuestos", getPresupuestosParaObras, setPresupuestos],
    ];
    const respuestas = await Promise.allSettled(peticiones.map(([, fn]) => fn()));
    const siguientesErrores = {};
    respuestas.forEach((resultado, indice) => {
      const [nombre, , actualizar] = peticiones[indice];
      try {
        if (resultado.status === "rejected") throw resultado.reason;
        actualizar(getLista(resultado.value));
      } catch (error) {
        actualizar(null);
        siguientesErrores[nombre] = mensajeError(error);
      }
    });
    setErroresCarga(siguientesErrores);
    setCargando(false);
  }, []);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const clientesPorId = useMemo(
    () => new Map((clientes?.items || []).map((c) => [Number(c.id), c])),
    [clientes]
  );
  const tecnicosPorId = useMemo(
    () => new Map((tecnicos?.items || []).map((t) => [Number(t.id_usuario), t])),
    [tecnicos]
  );
  const presupuestosPorId = useMemo(
    () => new Map((presupuestos?.items || []).map((p) => [Number(p.id), p])),
    [presupuestos]
  );

  const obraElegida = useMemo(
    () => (obras?.items || []).find((o) => Number(o.id) === Number(obraSeleccionadaId)),
    [obras, obraSeleccionadaId]
  );

  useEffect(() => {
    setTecnicoEdicion(obraElegida?.id_tecnico ? String(obraElegida.id_tecnico) : "");
    setEstadoDestino(obraElegida?.estado || "En proceso");
    setCostoHoraEdicion(String(obraElegida?.costo_hora_tecnico ?? ""));
  }, [obraElegida?.id, obraElegida?.id_tecnico, obraElegida?.estado, obraElegida?.costo_hora_tecnico]);

  const obrasFiltradas = useMemo(
    () =>
      (obras?.items || []).filter((obra) => {
        const coincideEstado = filtroEstado === "Todos" || obra.estado === filtroEstado;
        const nombreCliente = clientesPorId.get(Number(obra.id_cliente))?.razon_social || "";
        const tec = tecnicosPorId.get(Number(obra.id_tecnico));
        const nombreTec = tec
          ? [tec.first_name, tec.last_name, tec.username].filter(Boolean).join(" ")
          : "";
        const texto = `${obra.id} ${obra.tipo_servicio} ${nombreCliente} ${nombreTec}`.toLowerCase();
        return coincideEstado && texto.includes(busqueda.trim().toLowerCase());
      }),
    [obras, filtroEstado, busqueda, clientesPorId, tecnicosPorId]
  );

  const listaObras = obras?.items || [];
  const enProceso = listaObras.filter((o) => o.estado === "En proceso").length;
  const finalizadas = listaObras.filter((o) => o.estado === "Finalizada").length;
  const sinTecnico = listaObras.filter((o) => !o.id_tecnico).length;
  const presupuestosElegibles = (presupuestos?.items || []).filter(
    (p) => p.estado === "Aprobado" && Number(p.id_cliente) === Number(clienteNuevo)
  );

  async function crearNuevaObra(event) {
    event.preventDefault();
    if (guardando || !puedeEditar) return;
    const datos = new FormData(event.currentTarget);
    const cliente = Number(datos.get("id_cliente"));
    const tipo = limpiarTexto(datos.get("tipo_servicio"), 100);
    const tecnicoValor = String(datos.get("id_tecnico") || "");
    const presupuestoValor = String(datos.get("id_presupuesto") || "");
    const tecnico = tecnicoValor ? Number(tecnicoValor) : null;
    const presupuesto = presupuestoValor ? Number(presupuestoValor) : null;
    // Vacío = hereda la tarifa del presupuesto (o el valor por defecto del servidor).
    const costoTexto = String(datos.get("costo_hora_tecnico") || "").trim();
    const costoHora = costoTexto === "" ? undefined : parseEntero(costoTexto, { min: 0, max: 10000000 });
    if (costoHora === null) {
      setFormError("La tarifa por hora del técnico debe ser un entero en pesos (>= 0).");
      return;
    }

    if (
      !clientesPorId.has(cliente) ||
      !tipo ||
      tipo.length > 100 ||
      (tecnico !== null && !tecnicosPorId.has(tecnico))
    ) {
      setFormError("Selecciona un cliente, un técnico válido y completa el tipo de servicio.");
      return;
    }
    if (presupuesto !== null) {
      const p = presupuestosPorId.get(presupuesto);
      if (!p || p.estado !== "Aprobado" || Number(p.id_cliente) !== cliente) {
        setFormError("El presupuesto debe estar aprobado y pertenecer al mismo cliente.");
        return;
      }
    }

    setGuardando(true);
    setFormError("");
    setAviso("");
    try {
      const nueva = await createObra({
        id_cliente: cliente,
        id_tecnico: tecnico,
        id_presupuesto: presupuesto,
        tipo_servicio: tipo,
        estado: "En proceso",
        ...(costoHora !== undefined ? { costo_hora_tecnico: costoHora } : {}),
      });
      setMostrarNuevo(false);
      setClienteNuevo("");
      setObraSeleccionadaId(nueva.id);
      setAviso(`Obra #${nueva.id} registrada correctamente.`);
      try {
        await cargarTodo();
      } catch {
        /* El registro ya fue guardado. */
      }
    } catch (error) {
      setFormError(mensajeError(error));
    } finally {
      setGuardando(false);
    }
  }

  async function guardarTecnico(event) {
    event.preventDefault();
    if (guardando || !puedeEditar || !obraElegida) return;
    const tecnico = tecnicoEdicion ? Number(tecnicoEdicion) : null;
    if (tecnico !== null && !tecnicosPorId.has(tecnico)) {
      setFormError("Selecciona un técnico existente y activo.");
      return;
    }
    const costoHora = parseEntero(costoHoraEdicion, { min: 0, max: 10000000 });
    if (costoHora === null) {
      setFormError("La tarifa por hora del técnico debe ser un entero en pesos (>= 0).");
      return;
    }
    setGuardando(true);
    setFormError("");
    setAviso("");
    try {
      await updateObra(obraElegida.id, { id_tecnico: tecnico, costo_hora_tecnico: costoHora });
      setAviso(`Asignación de la obra #${obraElegida.id} actualizada.`);
      await cargarTodo();
    } catch (error) {
      setFormError(mensajeError(error));
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstado(event) {
    event.preventDefault();
    if (guardando || !puedeEditar || !obraElegida || estadoDestino === obraElegida.estado) return;
    if (!ESTADOS.includes(estadoDestino)) return;
    if (
      !window.confirm(
        `¿Cambiar la obra #${obraElegida.id} de "${obraElegida.estado}" a "${estadoDestino}"?`
      )
    ) {
      return;
    }
    setGuardando(true);
    setFormError("");
    setAviso("");
    try {
      await updateObra(obraElegida.id, { estado: estadoDestino });
      setAviso(`Obra #${obraElegida.id}: nuevo estado "${estadoDestino}".`);
      await cargarTodo();
    } catch (error) {
      setFormError(mensajeError(error));
    } finally {
      setGuardando(false);
    }
  }

  function seleccionarObra(obra) {
    setPestanaDetalle(puedeEditar ? "resumen" : "operacion");
    setObraSeleccionadaId(obra.id);
    setFormError("");
    setAviso("");
  }

  const nombreTecnico = (id) => {
    if (!id) return "Sin asignar";
    const t = tecnicosPorId.get(Number(id));
    if (!t) return `Técnico #${id}`;
    return [t.first_name, t.last_name].filter(Boolean).join(" ") || t.username;
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">PROYECTO OMEGA / GESTIÓN DE OBRAS</div>
          <h2 className="page-title">Obras y Técnicos</h2>
          <p className="page-description">
            Organiza trabajos, equipos y materiales, y consulta el avance de cada obra.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn ghost"
            disabled={cargando || guardando}
            onClick={cargarTodo}
          >
            {cargando ? "Actualizando..." : "Actualizar"}
          </button>
          {puedeEditar && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setMostrarNuevo((v) => !v);
                setFormError("");
                setAviso("");
              }}
            >
              {mostrarNuevo ? "Cancelar" : "+ Nueva obra"}
            </button>
          )}
        </div>
      </div>

      {aviso && (
        <div role="status" className="success-banner" style={{ marginBottom: 15 }}>
          {aviso}
        </div>
      )}
      {formError && (
        <div role="alert" className="error-banner" style={{ marginBottom: 15 }}>
          {formError}
        </div>
      )}
      {Object.entries(erroresCarga).map(([seccion, mensaje]) => (
        <div className="error-banner" role="alert" key={seccion} style={{ marginBottom: 10 }}>
          No se pudo cargar {seccion}: {mensaje}
        </div>
      ))}
      {cargando && (
        <p className="helper" role="status">
          Cargando información...
        </p>
      )}

      <div className="stat-grid">
        <Stat
          title="Obras registradas"
          value={obras ? obras.total : "—"}
          meta="Total de obras"
          icon="♧"
        />
        <Stat
          title="En proceso"
          value={obras ? enProceso : "—"}
          meta="Obras cargadas"
          icon="◷"
          accent="#12a278"
        />
        <Stat
          title="Finalizadas"
          value={obras ? finalizadas : "—"}
          meta="Obras cargadas"
          icon="✓"
          accent="#3b82f6"
        />
        <Stat
          title="Sin técnico"
          value={obras ? sinTecnico : "—"}
          meta="Requieren asignación"
          icon="!"
          accent="#ec9a25"
        />
      </div>

      {mostrarNuevo && puedeEditar && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3>Registrar obra</h3>
          <p className="helper">
            Se creará en estado "En proceso". Un presupuesto es opcional y debe estar aprobado.
          </p>
          <form onSubmit={crearNuevaObra}>
            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="obra-cliente">Cliente mandante *</label>
                <select
                  id="obra-cliente"
                  className="form-control"
                  name="id_cliente"
                  value={clienteNuevo}
                  onChange={(e) => setClienteNuevo(e.target.value)}
                  required
                  disabled={!clientes?.items.length}
                >
                  <option value="" disabled>
                    Selecciona un cliente
                  </option>
                  {(clientes?.items || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.razon_social} ({c.rut})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="obra-tipo">Tipo de servicio *</label>
                <input
                  id="obra-tipo"
                  className="form-control"
                  name="tipo_servicio"
                  maxLength={100}
                  placeholder="Ej.: Mantención de cámara frigorífica"
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="obra-costo-hora">Tarifa por hora del técnico (CLP, opcional)</label>
                <input
                  id="obra-costo-hora"
                  className="form-control"
                  {...propsEntero({ max: 10000000 })}
                  name="costo_hora_tecnico"
                  placeholder="Vacío = la del presupuesto"
                />
              </div>
              <div className="form-field">
                <label htmlFor="obra-tecnico">Técnico asignado</label>
                <select
                  id="obra-tecnico"
                  className="form-control"
                  name="id_tecnico"
                  defaultValue=""
                >
                  <option value="">Sin asignar por ahora</option>
                  {(tecnicos?.items || []).map((t) => (
                    <option key={t.id_usuario} value={t.id_usuario}>
                      {[t.first_name, t.last_name].filter(Boolean).join(" ") || t.username} (
                      {t.username})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="obra-presupuesto">
                  Presupuesto aprobado del cliente (opcional)
                </label>
                <select
                  key={clienteNuevo}
                  id="obra-presupuesto"
                  className="form-control"
                  name="id_presupuesto"
                  defaultValue=""
                >
                  <option value="">Sin presupuesto asociado</option>
                  {presupuestosElegibles.map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.id} — {money(p.monto_total)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {!clientes?.items.length && (
              <p className="helper" role="status">
                Primero crea un cliente en Clientes y Finanzas.
              </p>
            )}
            {tecnicos && tecnicos.items.length === 0 && (
              <p className="helper">
                No hay técnicos activos. Puedes crear la obra y asignar uno después desde Usuarios y
                Seguridad.
              </p>
            )}
            <button
              type="submit"
              className="btn primary"
              disabled={guardando || cargando || !clientes?.items.length}
            >
              {guardando ? "Guardando..." : "Guardar obra"}
            </button>
          </form>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="page-heading">
          <h3>Obras registradas</h3>
          <span className="helper">{obrasFiltradas.length} visibles</span>
        </div>
        <div className="toolbar">
          <input
            className="form-control search"
            aria-label="Buscar obras"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por ID, servicio, cliente o técnico"
          />
          <select
            className="form-control"
            style={{ maxWidth: 220 }}
            aria-label="Filtrar por estado"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
          >
            <option>Todos</option>
            {ESTADOS.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </div>
        {obras && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Servicio</th>
                  <th>Cliente</th>
                  <th>Técnico</th>
                  <th>Estado</th>
                  <th>Fecha</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {obrasFiltradas.map((obra) => (
                  <tr key={obra.id}>
                    <td>#{obra.id}</td>
                    <td>
                      <strong>{obra.tipo_servicio}</strong>
                    </td>
                    <td>
                      {clientesPorId.get(Number(obra.id_cliente))?.razon_social ||
                        `Cliente #${obra.id_cliente}`}
                    </td>
                    <td>{nombreTecnico(obra.id_tecnico)}</td>
                    <td>
                      <span className={`tag ${estadoClase(obra.estado)}`}>{obra.estado}</span>
                    </td>
                    <td>{textoFecha(obra.fecha_creacion)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn ghost tiny"
                        onClick={() => seleccionarObra(obra)}
                      >
                        {Number(obraSeleccionadaId) === Number(obra.id)
                          ? "Seleccionada"
                          : "Ver / Gestionar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {obras && obrasFiltradas.length === 0 && (
          <p className="helper">No hay obras que coincidan con los filtros.</p>
        )}
        {obras && obras.total > obras.items.length && (
          <p className="helper">
            Mostrando {obras.items.length} de {obras.total} obras; el servidor devolvió una página
            de resultados.
          </p>
        )}
      </div>

      {obraElegida && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="page-heading">
            <div>
              <h3>Detalle de la obra #{obraElegida.id}</h3>
              <p className="helper">{obraElegida.tipo_servicio}</p>
            </div>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setObraSeleccionadaId(null)}
            >
              Cerrar detalle
            </button>
          </div>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="form-field">
              <label>Cliente mandante</label>
              <strong>
                {clientesPorId.get(Number(obraElegida.id_cliente))?.razon_social ||
                  `Cliente #${obraElegida.id_cliente}`}
              </strong>
            </div>
            <div className="form-field">
              <label>Estado actual</label>
              <span>
                <span className={`tag ${estadoClase(obraElegida.estado)}`}>
                  {obraElegida.estado}
                </span>
              </span>
            </div>
            <div className="form-field">
              <label>Técnico asignado</label>
              <strong>{nombreTecnico(obraElegida.id_tecnico)}</strong>
            </div>
            <div className="form-field">
              <label>Presupuesto asociado</label>
              <strong>
                {obraElegida.id_presupuesto
                  ? `#${obraElegida.id_presupuesto}${rolActual === "Técnico" ? "" : ` — ${money(presupuestosPorId.get(Number(obraElegida.id_presupuesto))?.monto_total ?? 0)}`}`
                  : "Sin presupuesto"}
              </strong>
            </div>
          </div>

          <div className="omega-obra-pestanas" role="tablist" aria-label="Secciones de la obra">
            {[
              { id: "resumen", label: "Resumen", financiero: true },
              { id: "operacion", label: "Operación" },
              { id: "gastos", label: "Gastos", financiero: true },
              { id: "cierre", label: "Cierre" },
            ]
              .filter((p) => !p.financiero || puedeEditar)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={pestanaDetalle === p.id}
                  className={pestanaDetalle === p.id ? "omega-obra-tab activo" : "omega-obra-tab"}
                  onClick={() => setPestanaDetalle(p.id)}
                >
                  {p.label}
                </button>
              ))}
          </div>
          <p className="omega-ayuda-pestanas">
            Muestra solo la sección que necesitas. Los datos se guardan al confirmar cada
            formulario.
          </p>

          {(pestanaDetalle === "operacion" || pestanaDetalle === "cierre") &&
            (puedeEditar ? (
              <div className="grid-2 equal" style={{ marginTop: 14 }}>
                <div
                  className="card"
                  style={{
                    boxShadow: "none",
                    display: pestanaDetalle === "operacion" ? undefined : "none",
                  }}
                >
                  <h3>Asignar o cambiar técnico</h3>
                  <form onSubmit={guardarTecnico}>
                    <div className="form-field">
                      <label htmlFor="obra-edit-tecnico">Técnico activo</label>
                      <select
                        id="obra-edit-tecnico"
                        className="form-control"
                        value={tecnicoEdicion}
                        onChange={(e) => setTecnicoEdicion(e.target.value)}
                      >
                        <option value="">Sin técnico asignado</option>
                        {(tecnicos?.items || []).map((t) => (
                          <option key={t.id_usuario} value={t.id_usuario}>
                            {[t.first_name, t.last_name].filter(Boolean).join(" ") || t.username}{" "}
                            ({t.username})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label htmlFor="obra-edit-costo-hora">Tarifa por hora del técnico (CLP)</label>
                      <input
                        id="obra-edit-costo-hora"
                        className="form-control"
                        {...propsEntero({ max: 10000000, onValor: setCostoHoraEdicion })}
                        value={costoHoraEdicion}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn primary"
                      disabled={
                        guardando ||
                        cargando ||
                        !tecnicos ||
                        (tecnicoEdicion === String(obraElegida.id_tecnico ?? "") &&
                          costoHoraEdicion === String(obraElegida.costo_hora_tecnico ?? ""))
                      }
                    >
                      {guardando ? "Guardando..." : "Guardar asignación"}
                    </button>
                  </form>
                </div>
                <div
                  className="card"
                  style={{
                    boxShadow: "none",
                    display: pestanaDetalle === "cierre" ? undefined : "none",
                  }}
                >
                  <h3>Gestionar estado</h3>
                  <form onSubmit={cambiarEstado}>
                    <div className="form-field">
                      <label htmlFor="obra-edit-estado">Nuevo estado</label>
                      <select
                        id="obra-edit-estado"
                        className="form-control"
                        value={estadoDestino}
                        onChange={(e) => setEstadoDestino(e.target.value)}
                      >
                        {ESTADOS.map((e) => (
                          <option key={e} value={e}>
                            {e}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="btn primary"
                      disabled={guardando || cargando || estadoDestino === obraElegida.estado}
                    >
                      {guardando ? "Guardando..." : "Cambiar estado"}
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <p className="helper">Tu rol puede consultar las obras, pero no modificarlas.</p>
            ))}

          {pestanaDetalle === "resumen" &&
            obraElegida.estado === "Finalizada" &&
            ["Administrador General", "Administración"].includes(rolActual) && (
              <div className="card" style={{ margin: "14px 0", borderLeft: "4px solid #158b68" }}>
                <h3>Obra finalizada: gestionar cobro</h3>
                <p className="helper">
                  El trabajo está terminado. Puedes revisar el estado de la cuenta por cobrar
                  asociada o registrar abonos en Clientes y Finanzas.
                </p>
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => navigate(`/finance?obra=${obraElegida.id}`)}
                >
                  Ir a Finanzas y gestionar cobro
                </button>
              </div>
            )}

          {puedeEditar && (
            <div
              style={{
                display: ["resumen", "gastos"].includes(pestanaDetalle) ? undefined : "none",
              }}
            >
              <PanelRentabilidadObra
                key={`rentabilidad-${obraElegida.id}`}
                obraId={obraElegida.id}
                rol={rolActual}
                vista={pestanaDetalle === "gastos" ? "gastos" : "resumen"}
              />
            </div>
          )}
          <div
            style={{
              display: ["operacion", "cierre"].includes(pestanaDetalle) ? undefined : "none",
            }}
          >
            <ObrasOperaciones
              key={obraElegida.id}
              obra={obraElegida}
              sesion={{ ...sesion, nombre_rol: rolActual }}
              vista={pestanaDetalle === "cierre" ? "cierre" : "operacion"}
            />
          </div>
        </div>
      )}
    </div>
  );
}