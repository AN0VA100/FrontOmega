import ChecklistInspeccion, { checklistInicial } from "./components/obras/ChecklistInspeccion";
import SolicitudesTerreno from "./components/obras/SolicitudesTerreno";
import { sanearChecklist } from "./utils/sanitize";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { money } from "./data";
import { apiClient } from "./services/apiClient";
import { getArticulos, getMovimientosCardex, createMovimiento } from "./services/logisticaApi";
import {
  getHorasTrabajadas,
  registrarHorasTrabajadas,
  getHojasServicio,
  registrarHojaServicio,
  descargarPDFHojaServicio,
} from "./services/obrasApi";
import { mensajeErrorHttp } from "./utils/httpErrors";
import {
  parseDecimal,
  parseEntero,
  parseHoras,
  propsDecimal,
  propsEntero,
  propsHoras,
} from "./utils/sanitize";

const EDITAN_TERRENO = ["Administrador General", "Administración", "Supervisor de Obras", "Técnico"];
const EGRESAN_MATERIAL = ["Administrador General", "Bodega/Logística", "Técnico"];
const CONSULTAN_CARDEX = [
  "Administrador General",
  "Administración",
  "Bodega/Logística",
  "Supervisor de Obras",
  "Consulta",
];

function generarUUID() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function obtenerLista(resultado) {
  if (Array.isArray(resultado)) return resultado;
  if (Array.isArray(resultado?.results)) return resultado.results;
  throw new Error("No se pudo interpretar la información recibida.");
}

async function obtenerArticulosDisponibles() {
  try {
    return await getArticulos();
  } catch (err) {
    if (err?.response?.status === 403) {
      const { data } = await apiClient.get("logistica/lookups/articulos-activos/");
      return data;
    }
    throw err;
  }
}

const textoError = (error) => mensajeErrorHttp(error);

function fechaHora(valor) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? String(valor) : fecha.toLocaleString("es-CL");
}

function decimalCantidad(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? numero.toLocaleString("es-CL", { maximumFractionDigits: 2 })
    : String(valor);
}

function FirmaCliente({ firma, onFirma, disabled }) {
  const canvasRef = useRef(null);
  const dibujandoRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.getBoundingClientRect().width || 560;
    const h = 150;
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 2.3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#243f5d";
  }, []);

  function posicion(event) {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function inicio(event) {
    if (disabled) return;
    const canvas = canvasRef.current;
    canvas.setPointerCapture(event.pointerId);
    const { x, y } = posicion(event);
    const ctx = canvas.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    dibujandoRef.current = true;
    onFirma("");
  }

  function mover(event) {
    if (!dibujandoRef.current || disabled) return;
    const { x, y } = posicion(event);
    const ctx = canvasRef.current.getContext("2d");
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function terminar() {
    if (!dibujandoRef.current) return;
    dibujandoRef.current = false;
    onFirma(canvasRef.current.toDataURL("image/png"));
  }

  function limpiar() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    onFirma("");
  }

  return (
    <div className="form-field">
      <label>Firma de conformidad del cliente *</label>
      <canvas
        ref={canvasRef}
        onPointerDown={inicio}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        style={{
          width: "100%",
          height: 150,
          background: "#fff",
          border: "1px solid #b7cadb",
          borderRadius: 10,
          touchAction: "none",
          cursor: "crosshair",
        }}
        aria-label="Espacio para dibujar la firma del cliente"
      />
      <div className="actions" style={{ justifyContent: "space-between" }}>
        <span className="helper">
          {firma ? "Firma lista para guardar" : "Dibuja la firma con el mouse o dedo"}
        </span>
        <button type="button" className="btn ghost sm" onClick={limpiar} disabled={disabled}>
          Borrar firma
        </button>
      </div>
    </div>
  );
}

export default function ObrasOperaciones({ obra, sesion, vista = "completa" }) {
  const rol = sesion?.nombre_rol || sesion?.claims?.nombre_rol || "";
  const puedeTerreno = EDITAN_TERRENO.includes(rol);
  const verCostos = rol !== "Técnico";
  const puedeEgresar = EGRESAN_MATERIAL.includes(rol);
  const puedeLeerCardex = CONSULTAN_CARDEX.includes(rol);
  const obraCerrada = obra.estado === "Finalizada" || obra.estado === "Cancelada";

  const [horas, setHoras] = useState(null);
  const [hojas, setHojas] = useState(null);
  const [movimientos, setMovimientos] = useState(null);
  const [articulos, setArticulos] = useState(null);
  const [errores, setErrores] = useState({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState("");
  const [aviso, setAviso] = useState("");
  const [errorOperacion, setErrorOperacion] = useState("");
  const [filasMaterial, setFilasMaterial] = useState([
    { filaId: 1, articuloId: "", cantidad: "", uuid: null },
  ]);
  const proximaFilaMaterialRef = useRef(2);
  const [firma, setFirma] = useState("");
  const [firmaVersion, setFirmaVersion] = useState(0);
  const [rutaFoto, setRutaFoto] = useState("");
  const idempotenciaHojaRef = useRef(null);
  const [checklist, setChecklist] = useState(checklistInicial);

  const actualizar = useCallback(async () => {
    setCargando(true);
    const consultas = [
      ["horas", getHorasTrabajadas, setHoras],
      ["hojas de servicio", getHojasServicio, setHojas],
      ["artículos", obtenerArticulosDisponibles, setArticulos],
    ];
    if (puedeLeerCardex) {
      consultas.push(["movimientos de materiales", getMovimientosCardex, setMovimientos]);
    }
    const resultados = await Promise.allSettled(consultas.map(([, fn]) => fn()));
    const nuevosErrores = {};
    resultados.forEach((r, i) => {
      const [etiqueta, , setter] = consultas[i];
      if (r.status === "rejected") {
        setter(null);
        nuevosErrores[etiqueta] = textoError(r.reason);
      } else {
        try {
          setter(obtenerLista(r.value));
        } catch (e) {
          setter(null);
          nuevosErrores[etiqueta] = textoError(e);
        }
      }
    });
    setErrores(nuevosErrores);
    setCargando(false);
  }, [puedeLeerCardex]);

  useEffect(() => {
    actualizar();
  }, [actualizar]);

  const horasObra = useMemo(
    () => (horas || []).filter((h) => Number(h.id_obra) === Number(obra.id)),
    [horas, obra.id]
  );
  const hojasObra = useMemo(
    () => (hojas || []).filter((h) => Number(h.id_obra) === Number(obra.id)),
    [hojas, obra.id]
  );
  const egresosObra = useMemo(
    () =>
      (movimientos || []).filter(
        (m) => Number(m.id_obra) === Number(obra.id) && m.tipo_movimiento === "Egreso"
      ),
    [movimientos, obra.id]
  );
  const articulosPorId = useMemo(
    () => new Map((articulos || []).map((a) => [Number(a.id), a])),
    [articulos]
  );

  const requisitos = [
    { label: "Técnico asignado", ok: Boolean(obra.id_tecnico) },
    { label: "Horas trabajadas registradas", ok: horas === null ? null : horasObra.length > 0 },
    {
      label: "Material retirado del inventario",
      ok: movimientos === null ? null : egresosObra.length > 0,
    },
    {
      label: "Hoja de servicio firmada",
      ok: hojas === null ? null : hojasObra.some((h) => h.estado_firma && h.firma_canvas_base64),
    },
  ];

  async function guardarHoras(event) {
    event.preventDefault();
    if (guardando || !puedeTerreno || obraCerrada) return;
    if (!obra.id_tecnico) {
      setErrorOperacion("Asigna un técnico antes de registrar horas.");
      return;
    }
    const formulario = event.currentTarget;
    const form = new FormData(formulario);
    const cantidad = parseHoras(form.get("cantidad_horas"));
    // Vacío = el servidor usa la tarifa de la obra; un Técnico nunca envía tarifa.
    const textoCosto = verCostos ? String(form.get("costo_hora") ?? "").trim() : "";
    const precio = textoCosto === "" ? undefined : parseEntero(textoCosto);
    if (cantidad === null || precio === null) {
      setErrorOperacion("Ingresa entre 0,1 y 24 horas por jornada y un costo por hora entero en pesos.");
      return;
    }
    setGuardando("horas");
    setErrorOperacion("");
    setAviso("");
    try {
      await registrarHorasTrabajadas({
        id_obra: obra.id,
        id_tecnico: obra.id_tecnico,
        cantidad_horas: cantidad.toFixed(2),
        ...(precio !== undefined ? { costo_hora: precio } : {}),
      });
      formulario.reset();
      setAviso("Horas de trabajo registradas.");
      await actualizar();
    } catch (err) {
      setErrorOperacion(
        textoError(err) + " Si no sabes si se guardó, revisa el historial antes de volver a enviar."
      );
    } finally {
      setGuardando("");
    }
  }

  function cambiarFilaMaterial(filaId, cambios) {
    if (guardando) return;
    setFilasMaterial((prev) =>
      prev.map((f) => (f.filaId === filaId ? { ...f, ...cambios, uuid: null } : f))
    );
  }

  function agregarFilaMaterial() {
    if (guardando || filasMaterial.length >= 20) return;
    const filaId = proximaFilaMaterialRef.current++;
    setFilasMaterial((prev) => [...prev, { filaId, articuloId: "", cantidad: "", uuid: null }]);
  }

  function quitarFilaMaterial(filaId) {
    if (guardando || filasMaterial.length < 2) return;
    setFilasMaterial((prev) => prev.filter((f) => f.filaId !== filaId));
  }

  async function guardarEgresos(event) {
    event.preventDefault();
    if (guardando || !puedeEgresar || obraCerrada) return;
    if (!articulos || articulos.length === 0) {
      setErrorOperacion("Primero debes disponer de artículos registrados.");
      return;
    }

    const idsVistos = new Set();
    const validos = [];
    for (const [indice, fila] of filasMaterial.entries()) {
      const articulo = articulosPorId.get(Number(fila.articuloId));
      const cantidad = parseDecimal(fila.cantidad);
      if (!fila.articuloId || !articulo || cantidad === null) {
        setErrorOperacion(
          `Revisa la fila ${indice + 1}: selecciona un artículo y una cantidad positiva de hasta dos decimales.`
        );
        return;
      }
      if (idsVistos.has(articulo.id)) {
        setErrorOperacion(
          `El artículo "${articulo.nombre}" está repetido. Indica la cantidad total en una sola fila.`
        );
        return;
      }
      idsVistos.add(articulo.id);
      if (cantidad > Number(articulo.stock_disponible)) {
        setErrorOperacion(
          `No hay existencias suficientes de "${articulo.nombre}". Disponible: ${decimalCantidad(articulo.stock_disponible)} ${articulo.unidad_medida || "unidades"}.`
        );
        return;
      }
      validos.push({ ...fila, articulo, cantidadNumero: cantidad });
    }

    const resumen = validos
      .map(
        (v) =>
          `• ${v.articulo.nombre}: ${decimalCantidad(v.cantidadNumero)} ${v.articulo.unidad_medida || "unidades"}`
      )
      .join("\n");
    if (
      !window.confirm(
        `¿Registrar ${validos.length} material(es) utilizado(s) en la obra #${obra.id}?\n\n${resumen}\n\nSe descontarán de las existencias. Esta acción genera movimientos permanentes.`
      )
    ) {
      return;
    }

    const filasConUuid = validos.map((v) => ({
      ...v,
      uuid: v.uuid || generarUUID(),
    }));
    setFilasMaterial(filasConUuid.map(({ articulo, cantidadNumero, ...fila }) => fila));
    setGuardando("materiales");
    setErrorOperacion("");
    setAviso("");

    const registrados = new Set();
    let fallo = null;
    for (const fila of filasConUuid) {
      try {
        const precio = Math.max(0, Math.trunc(Number(fila.articulo.precio_lista_vigente) || 0));
        await createMovimiento({
          client_uuid: fila.uuid,
          id_obra: obra.id,
          id_articulo: fila.articulo.id,
          tipo_movimiento: "Egreso",
          cantidad: fila.cantidadNumero.toFixed(2),
          precio_unitario: precio,
        });
        registrados.add(fila.filaId);
      } catch (err) {
        fallo = { articulo: fila.articulo.nombre, detalle: textoError(err) };
        break;
      }
    }

    const pendientes = filasConUuid
      .filter((f) => !registrados.has(f.filaId))
      .map(({ articulo, cantidadNumero, ...fila }) => fila);
    setFilasMaterial(
      pendientes.length
        ? pendientes
        : [{ filaId: proximaFilaMaterialRef.current++, articuloId: "", cantidad: "", uuid: null }]
    );

    try {
      if (registrados.size > 0) await actualizar();
    } finally {
      setGuardando("");
    }

    if (fallo) {
      if (registrados.size > 0) {
        setAviso(
          `${registrados.size} material(es) registrado(s). Los restantes siguen en el formulario.`
        );
      }
      setErrorOperacion(
        `No se pudo confirmar el registro de "${fallo.articulo}": ${fallo.detalle}. Puedes volver a intentar los materiales pendientes: conservan su identificador para evitar duplicaciones.`
      );
    } else {
      setAviso(
        `${registrados.size} material(es) descontado(s) del inventario y asociado(s) a esta obra.`
      );
    }
  }

  async function guardarHoja(event) {
    event.preventDefault();
    if (guardando || !puedeTerreno || obraCerrada) return;
    if (!firma) {
      setErrorOperacion("La hoja requiere la firma de conformidad del cliente.");
      return;
    }
    const url = rutaFoto.trim();
    if (url && !/^https:\/\//i.test(url)) {
      setErrorOperacion("El enlace de la fotografía debe comenzar por https://.");
      return;
    }
    if (!idempotenciaHojaRef.current) idempotenciaHojaRef.current = generarUUID();
    setGuardando("hoja");
    setErrorOperacion("");
    setAviso("");
    try {
      await registrarHojaServicio({
        client_uuid: idempotenciaHojaRef.current,
        id_obra: obra.id,
        ruta_fotografia: url || null,
        firma_canvas_base64: firma,
        estado_firma: true,
        checklist: sanearChecklist(checklist),
      });
      idempotenciaHojaRef.current = null;
      setFirma("");
      setRutaFoto("");
      setChecklist(checklistInicial());
      setFirmaVersion((v) => v + 1);
      setAviso("Hoja de servicio firmada y guardada correctamente.");
      await actualizar();
    } catch (err) {
      setErrorOperacion(
        textoError(err) + " Comprueba las hojas registradas antes de reenviar."
      );
    } finally {
      setGuardando("");
    }
  }

  async function descargar(hojaId) {
    if (guardando) return;
    setGuardando("pdf");
    setErrorOperacion("");
    try {
      const blob = await descargarPDFHojaServicio(hojaId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Hoja_servicio_${hojaId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setErrorOperacion(textoError(e));
    } finally {
      setGuardando("");
    }
  }

  return (
    <section style={{ marginTop: 22 }} aria-label="Operación y cierre de obra">
      <div className="page-heading" style={{ marginBottom: 12 }}>
        <div>
          <h3>Operación y cierre de obra</h3>
          <p className="helper">Control de horas, materiales, comprobantes y costos del trabajo.</p>
        </div>
        <button
          type="button"
          className="btn ghost"
          onClick={actualizar}
          disabled={cargando || !!guardando}
        >
          {cargando ? "Actualizando..." : "Actualizar registros"}
        </button>
      </div>
      {aviso && (
        <div className="success-banner" role="status">
          {aviso}
        </div>
      )}
      {errorOperacion && (
        <div className="error-banner" role="alert">
          {errorOperacion}
        </div>
      )}
      {Object.entries(errores).map(([seccion, detalle]) => (
        <div className="error-banner" key={seccion} role="alert">
          No fue posible consultar {seccion}: {detalle}
        </div>
      ))}

      <div
        className="card"
        style={{
          boxShadow: "none",
          marginBottom: 16,
          display: vista === "operacion" ? "none" : undefined,
        }}
      >
        <h3>Requisitos para finalizar</h3>
        <p className="helper">
          Los cuatro requisitos deben cumplirse. El sistema comprobará todo antes de permitir el
          cierre.
        </p>
        <div className="grid-2 equal" style={{ gap: 8, marginTop: 12 }}>
          {requisitos.map((r, i) => (
            <div
              key={i}
              className="list-row"
              style={{ border: "1px solid #e0e9f1", borderRadius: 10, padding: "10px 12px" }}
            >
              <span
                style={{
                  fontWeight: 800,
                  color: r.ok === true ? "#0b9061" : r.ok === false ? "#b56a16" : "#718499",
                }}
              >
                {r.ok === true ? "✓" : r.ok === false ? "○" : "?"}
              </span>
              <strong>{r.label}</strong>
              <span className="helper" style={{ marginLeft: "auto" }}>
                {r.ok === true ? "Listo" : r.ok === false ? "Pendiente" : "Sin comprobar"}
              </span>
            </div>
          ))}
        </div>
        {obraCerrada && (
          <p className="helper">
            Esta obra ya está {obra.estado.toLowerCase()}. No se aceptan nuevos registros desde esta
            pantalla.
          </p>
        )}
        {!puedeLeerCardex && (
          <p className="helper">
            El historial de materiales solo puede ser consultado por un perfil autorizado. El cierre
            será validado igualmente por el sistema.
          </p>
        )}
      </div>

      <div
        className="grid-2 equal"
        style={{
          alignItems: "start",
          marginBottom: 16,
          display: vista === "cierre" ? "none" : undefined,
        }}
      >
        <div className="card" style={{ boxShadow: "none" }}>
          <h3>1. Horas trabajadas</h3>
          <p className="helper">
            Registra las horas realizadas por el técnico asignado{verCostos ? " y su costo unitario" : ""}.
          </p>
          {puedeTerreno && !obraCerrada && (
            <form onSubmit={guardarHoras}>
              <p className="helper">
                Técnico:{" "}
                <strong>{obra.id_tecnico ? `#${obra.id_tecnico}` : "Primero asigna uno"}</strong>
              </p>
              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="hora-cantidad">Horas *</label>
                  <input
                    id="hora-cantidad"
                    className="form-control"
                    {...propsHoras()}
                    name="cantidad_horas"
                    placeholder="Ej.: 2.5"
                    required
                  />
                </div>
                {verCostos && (
                  <div className="form-field">
                    <label htmlFor="hora-costo">Costo por hora (CLP, opcional)</label>
                    <input
                      id="hora-costo"
                      className="form-control"
                      {...propsEntero()}
                      name="costo_hora"
                      placeholder={`Tarifa de la obra: ${obra.costo_hora_tecnico ?? 15000}`}
                    />
                  </div>
                )}
              </div>
              <button
                type="submit"
                className="btn primary"
                disabled={!!guardando || cargando || !obra.id_tecnico}
              >
                {guardando === "horas" ? "Guardando..." : "Registrar horas"}
              </button>
            </form>
          )}
          <h4 style={{ marginTop: 18 }}>
            Horas registradas ({horas === null ? "—" : horasObra.length})
          </h4>
          {horas !== null && horasObra.length === 0 && (
            <p className="helper">Aún no se registran horas.</p>
          )}
          {horasObra.length > 0 && (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Técnico</th>
                    <th>Horas</th>
                    {verCostos && <th>Costo por hora</th>}
                    {verCostos && <th>Subtotal</th>}
                  </tr>
                </thead>
                <tbody>
                  {horasObra.map((h) => (
                    <tr key={h.id}>
                      <td>#{h.id_tecnico}</td>
                      <td>{decimalCantidad(h.cantidad_horas)}</td>
                      {verCostos && <td>{money(h.costo_hora)}</td>}
                      {verCostos && (
                        <td>{money(Math.round(Number(h.cantidad_horas) * Number(h.costo_hora)))}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card" style={{ boxShadow: "none" }}>
          <h3>2. Materiales utilizados</h3>
          <p className="helper">
            Los materiales registrados se descuentan de las existencias disponibles.
          </p>
          {puedeEgresar && !obraCerrada && (
            <form onSubmit={guardarEgresos}>
              {filasMaterial.map((fila, indice) => {
                const articulo = articulosPorId.get(Number(fila.articuloId));
                const disponible = articulo ? Number(articulo.stock_disponible) : null;
                const solicitado = fila.cantidad.trim() === "" ? null : Number(fila.cantidad);
                const excedeStock =
                  articulo &&
                  solicitado !== null &&
                  Number.isFinite(solicitado) &&
                  solicitado > disponible;
                const sinExistencias = articulo && disponible <= 0;
                return (
                  <div
                    key={fila.filaId}
                    style={{
                      border: "1px solid #dce7f1",
                      borderRadius: 12,
                      padding: 12,
                      marginBottom: 12,
                    }}
                  >
                    <div
                      className="actions"
                      style={{ justifyContent: "space-between", marginBottom: 8 }}
                    >
                      <strong>Material {indice + 1}</strong>
                      {filasMaterial.length > 1 && (
                        <button
                          type="button"
                          className="btn danger tiny"
                          disabled={!!guardando}
                          onClick={() => quitarFilaMaterial(fila.filaId)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    <div className="form-grid">
                      <div className="form-field">
                        <label htmlFor={`egreso-articulo-${fila.filaId}`}>Artículo *</label>
                        <select
                          id={`egreso-articulo-${fila.filaId}`}
                          className="form-control"
                          value={fila.articuloId}
                          onChange={(e) =>
                            cambiarFilaMaterial(fila.filaId, { articuloId: e.target.value })
                          }
                          required
                          disabled={!!guardando}
                        >
                          <option value="">Selecciona un artículo</option>
                          {(articulos || []).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.nombre} — disponible: {decimalCantidad(a.stock_disponible)}{" "}
                              {a.unidad_medida}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-field">
                        <label htmlFor={`egreso-cantidad-${fila.filaId}`}>
                          Cantidad utilizada *
                        </label>
                        <input
                          id={`egreso-cantidad-${fila.filaId}`}
                          {...propsDecimal({
                            onValor: (cantidad) => cambiarFilaMaterial(fila.filaId, { cantidad }),
                          })}
                          className="form-control"
                          required
                          disabled={!!guardando}
                          placeholder="Ej.: 2"
                          aria-invalid={Boolean(excedeStock)}
                          aria-describedby={articulo ? `egreso-stock-${fila.filaId}` : undefined}
                          style={
                            excedeStock
                              ? { borderColor: "#bc293e", boxShadow: "0 0 0 2px rgba(188,41,62,.12)" }
                              : undefined
                          }
                          value={fila.cantidad}
                        />
                        {articulo && (
                          <span
                            id={`egreso-stock-${fila.filaId}`}
                            role={excedeStock || sinExistencias ? "alert" : "status"}
                            style={{
                              fontSize: 12,
                              lineHeight: 1.5,
                              color: excedeStock || sinExistencias ? "#a51e29" : "#45657e",
                              fontWeight: excedeStock || sinExistencias ? 700 : 500,
                            }}
                          >
                            {sinExistencias
                              ? `Sin existencias de ${articulo.nombre}. Selecciona otro material o espera una reposición.`
                              : excedeStock
                                ? `Stock insuficiente: solicitaste ${decimalCantidad(solicitado)} ${articulo.unidad_medida || "unidades"}, pero solo tenemos ${decimalCantidad(disponible)} disponibles. Reduce la cantidad para continuar.`
                                : `Disponible: ${decimalCantidad(disponible)} ${articulo.unidad_medida || "unidades"}.`}
                          </span>
                        )}
                      </div>
                    </div>
                    {verCostos && articulo && (
                      <p className="helper" style={{ marginTop: 0 }}>
                        Valor de referencia:{" "}
                        <strong>{money(articulo.precio_lista_vigente)}</strong> por{" "}
                        {articulo.unidad_medida || "unidad"}.
                        {Number(articulo.precio_lista_vigente) === 0 && (
                          <strong> Este artículo tiene un precio registrado de $0.</strong>
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
              <div className="actions" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={agregarFilaMaterial}
                  disabled={!!guardando || cargando || filasMaterial.length >= 20}
                >
                  + Agregar material
                </button>
                <button
                  type="submit"
                  className="btn primary"
                  disabled={!!guardando || cargando || !articulos?.length}
                >
                  {guardando === "materiales"
                    ? "Registrando materiales..."
                    : `Registrar ${filasMaterial.length} material(es)`}
                </button>
              </div>
              <p className="helper">
                Puedes incluir hasta 20 artículos distintos. Si falla alguna salida, se mostrarán
                los materiales pendientes sin repetir los confirmados.
              </p>
            </form>
          )}
          {!puedeEgresar && (
            <p className="helper">
              Para descontar materiales, utiliza una cuenta de Bodega o un perfil autorizado.
            </p>
          )}
          <h4 style={{ marginTop: 18 }}>
            Salidas registradas ({movimientos === null ? "—" : egresosObra.length})
          </h4>
          {movimientos === null ? (
            <p className="helper">
              Este perfil no puede consultar el historial o la consulta no está disponible.
            </p>
          ) : egresosObra.length === 0 ? (
            <p className="helper">No se registran salidas de material para esta obra.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Artículo</th>
                    <th>Cantidad</th>
                    {verCostos && <th>Valor unitario</th>}
                  </tr>
                </thead>
                <tbody>
                  {egresosObra.map((m) => (
                    <tr key={m.id}>
                      <td>
                        {m.articulo_nombre ||
                          articulosPorId.get(Number(m.id_articulo))?.nombre ||
                          `#${m.id_articulo}`}
                      </td>
                      <td>{decimalCantidad(m.cantidad)}</td>
                      {verCostos && <td>{money(m.precio_unitario)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div
        className="card"
        style={{
          boxShadow: "none",
          marginBottom: 16,
          display: vista === "operacion" ? "none" : undefined,
        }}
      >
        <h3>3. Hojas de servicio y firma</h3>
        <p className="helper">
          El cliente debe firmar su conformidad. Puedes adjuntar el enlace de una fotografía ya
          subida a un servicio seguro.
        </p>
        {puedeTerreno && !obraCerrada && (
          <form onSubmit={guardarHoja}>
            <div className="form-field">
              <label htmlFor="obra-foto">Enlace HTTPS a fotografía (opcional)</label>
              <input
                id="obra-foto"
                className="form-control"
                type="url"
                maxLength={500}
                placeholder="https://..."
                value={rutaFoto}
                onChange={(e) => {
                  setRutaFoto(e.target.value);
                  idempotenciaHojaRef.current = null;
                }}
              />
              <span className="helper">
                Todavía no existe carga directa de imágenes en este módulo. No es necesario adjuntar
                una foto para guardar la hoja.
              </span>
            </div>
            <ChecklistInspeccion
              items={checklist}
              disabled={!!guardando}
              onChange={(items) => {
                setChecklist(items);
                idempotenciaHojaRef.current = null;
              }}
            />
            <FirmaCliente
              key={`${obra.id}-${firmaVersion}`}
              firma={firma}
              onFirma={(v) => {
                setFirma(v);
                idempotenciaHojaRef.current = null;
              }}
              disabled={!!guardando}
            />
            <button
              type="submit"
              className="btn primary"
              disabled={!!guardando || cargando || !firma}
            >
              {guardando === "hoja" ? "Guardando..." : "Guardar hoja firmada"}
            </button>
          </form>
        )}
        <h4 style={{ marginTop: 18 }}>
          Hojas registradas ({hojas === null ? "—" : hojasObra.length})
        </h4>
        {hojas !== null && hojasObra.length === 0 && (
          <p className="helper">No se han guardado hojas de servicio.</p>
        )}
        {hojasObra.length > 0 && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Fecha</th>
                  <th>Firma</th>
                  <th>Checklist</th>
                  <th>Comprobante</th>
                </tr>
              </thead>
              <tbody>
                {hojasObra.map((h) => (
                  <tr key={h.id}>
                    <td>#{h.id}</td>
                    <td>{fechaHora(h.fecha_servicio)}</td>
                    <td>{h.estado_firma ? "Firmada" : "Pendiente"}</td>
                    <td>{h.checklist?.length ? `${h.checklist.filter((c) => c.realizado).length}/${h.checklist.length}` : "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="btn ghost tiny"
                        onClick={() => descargar(h.id)}
                        disabled={!!guardando}
                      >
                        {guardando === "pdf" ? "Descargando..." : "Descargar PDF"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {rol !== "Bodega/Logística" && <SolicitudesTerreno obraId={obra.id} />}
    </section>
  );
}