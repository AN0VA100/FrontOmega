import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DataCard, Stat, Tag } from "./ui";
import { money, nfmt } from "./data";
import { getDashboardKPIs, getAlertasStock } from "./services/dashboardApi";
import { getMovimientosCardex } from "./services/logisticaApi";
import { getRentabilidadObras, getCardexExcel } from "./services/reportesApi";

function listResult(value) {
  if (Array.isArray(value)) return { items: value, count: value.length };
  if (Array.isArray(value?.results)) return { items: value.results, count: Number(value.count ?? value.results.length) };
  throw new Error("Formato de listado inesperado.");
}

function errorText(error) {
  if (error?.response?.status === 403) return "Tu usuario no tiene permiso para este reporte.";
  if (error?.response?.status === 401) return "La sesión ha vencido. Vuelve a iniciar sesión.";
  if (typeof error?.response?.data?.detail === "string") return error.response.data.detail;
  return error?.message || "No fue posible obtener los datos.";
}

function fechaLocal(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("es-CL");
}

function diferencia(value) {
  const num = Number(value);
  return Number.isFinite(num) ? nfmt(num) : "—";
}

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export default function ReportesReal() {
  const [kpis, setKpis] = useState(null);
  const [rentabilidad, setRentabilidad] = useState(null);
  const [alertas, setAlertas] = useState(null);
  const [movimientos, setMovimientos] = useState(null);
  const [errores, setErrores] = useState({});
  const [loading, setLoading] = useState(true);
  const [descargando, setDescargando] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [filtro, setFiltro] = useState("Todos");
  const [busqueda, setBusqueda] = useState("");

  const actualizar = useCallback(async () => {
    setLoading(true);
    const peticiones = [
      ["Indicadores", getDashboardKPIs, setKpis, false],
      ["Rentabilidad", getRentabilidadObras, setRentabilidad, true],
      ["Alertas", getAlertasStock, setAlertas, true],
      ["Cardex", getMovimientosCardex, setMovimientos, true],
    ];
    const resultados = await Promise.allSettled(peticiones.map(([, fn]) => fn()));
    const erroresNuevos = {};
    resultados.forEach((r, index) => {
      const [name, , setValue, isList] = peticiones[index];
      try {
        if (r.status === "rejected") throw r.reason;
        setValue(isList ? listResult(r.value) : r.value);
      } catch (error) {
        setValue(null);
        erroresNuevos[name] = errorText(error);
      }
    });
    setErrores(erroresNuevos);
    setLoading(false);
  }, []);

  useEffect(() => {
    actualizar();
  }, [actualizar]);

  const tipos = ["Todos", "Ingreso", "Egreso", "Merma", "Cambio", "Devolucion", "Reversa"];
  const filtrados = useMemo(
    () =>
      (movimientos?.items || []).filter((m) => {
        const coincideTipo =
          filtro === "Todos" || normalizarTexto(m.tipo_movimiento) === normalizarTexto(filtro);
        const texto = `${m.id || ""} ${m.articulo_nombre || ""} ${m.usuario_username || ""} ${m.id_obra || ""}`.toLowerCase();
        return coincideTipo && texto.includes(busqueda.toLowerCase());
      }),
    [movimientos, filtro, busqueda]
  );

  async function descargarExcel() {
    if (descargando) return;
    setDescargando(true);
    setDownloadError("");
    try {
      const blob = await getCardexExcel();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "Reporte_Cardex_FYAG.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      setDownloadError(errorText(error));
    } finally {
      setDescargando(false);
    }
  }

  const listaAlertas = alertas?.items || [];
  const listaRentabilidad = rentabilidad?.items || [];
  const totalObras = kpis?.obras_por_estado
    ? Object.values(kpis.obras_por_estado).reduce((sum, n) => sum + Number(n || 0), 0)
    : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">PROYECTO OMEGA / DATOS REALES</div>
          <h2 className="page-title">Reportes y trazabilidad</h2>
          <p className="page-description">Consultas de Cardex, alertas y rentabilidad directamente desde Django.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn ghost" disabled={loading} onClick={actualizar}>
            {loading ? "Actualizando..." : "Actualizar"}
          </button>
          <button type="button" className="btn primary" disabled={descargando} onClick={descargarExcel}>
            {descargando ? "Exportando..." : "Descargar Cardex Excel"}
          </button>
        </div>
      </div>

      {loading && <p className="helper" role="status">Consultando reportes del ERP...</p>}
      {Object.entries(errores).map(([source, msg]) => (
        <div className="card" key={source} role="alert" style={{ color: "#b32433", marginBottom: 12 }}>
          Error en {source}: {msg}
        </div>
      ))}
      {downloadError && (
        <div className="card" role="alert" style={{ color: "#b32433", marginBottom: 12 }}>
          No se pudo descargar Excel: {downloadError}
        </div>
      )}

      <div className="stat-grid">
        <Stat title="Movimientos Cardex" value={movimientos ? movimientos.count : "—"} meta="Historial de operaciones" icon="↔" />
        <Stat title="Obras registradas" value={totalObras == null ? "—" : diferencia(totalObras)} meta="Conteo del backend" icon="♧" accent="#12a278" />
        <Stat title="Stock crítico" value={kpis ? diferencia(kpis.alertas_stock_critico) : "—"} meta="Alertas de stock" icon="!" accent="#ec9a25" />
        <Stat title="Compras del mes" value={kpis ? money(kpis.compras_del_mes) : "—"} meta="Total con IVA del mes" icon="$" accent="#8467e8" />
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="page-heading">
          <div>
            <h3>Trazabilidad: historial de Cardex</h3>
            <p className="helper">Movimientos históricos; no es una simulación.</p>
          </div>
        </div>
        <div className="top-actions" style={{ marginBottom: 16 }}>
          <select
            className="form-control"
            aria-label="Filtrar movimiento"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            style={{ maxWidth: 210 }}
          >
            {tipos.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <input
            className="form-control"
            aria-label="Buscar movimientos"
            placeholder="Buscar artículo, usuario, ID u obra"
            style={{ maxWidth: 300 }}
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        {movimientos && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Artículo</th>
                  <th>Movimiento</th>
                  <th>Cantidad</th>
                  <th>Usuario</th>
                  <th>Precio unitario</th>
                  <th>Obra</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((m) => (
                  <tr key={m.id}>
                    <td>{fechaLocal(m.fecha_movimiento)}</td>
                    <td>{m.articulo_nombre || `Artículo #${m.id_articulo}`}</td>
                    <td><Tag value={m.tipo_movimiento} /></td>
                    <td>{diferencia(m.cantidad)}</td>
                    <td>{m.usuario_username || `Usuario #${m.id_usuario}`}</td>
                    <td>{money(m.precio_unitario)}</td>
                    <td>{m.id_obra ? `#${m.id_obra}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {movimientos && filtrados.length === 0 && <p className="helper">No hay movimientos para este filtro.</p>}
        {movimientos && movimientos.count > movimientos.items.length && (
          <p className="helper">
            Se muestran {movimientos.items.length} de {movimientos.count} movimientos; el backend entregó una página de resultados. La exportación Excel incluye todo el historial.
          </p>
        )}
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <DataCard title="Alertas de stock" sub="Artículos cuyo stock está igual o bajo el mínimo">
          {alertas && listaAlertas.length === 0 && <p className="helper">Sin alertas actuales.</p>}
          {!alertas && <p className="helper">Sin datos disponibles de stock.</p>}
          {listaAlertas.map((a) => (
            <div className="list-row" key={a.id}>
              <span className="row-icon">!</span>
              <div className="flex-grow">
                <strong>{a.nombre}</strong>
                <small>{a.codigo_interno} · Stock: {diferencia(a.stock_disponible)} · Mínimo: {diferencia(a.stock_minimo)}</small>
              </div>
              <span className="amount minus">−{diferencia(a.deficit)}</span>
            </div>
          ))}
          {alertas && alertas.count > listaAlertas.length && <p className="helper">Solo se muestra la primera página de alertas.</p>}
        </DataCard>
        <DataCard title="Rentabilidad de obras" sub="Costos y márgenes calculados por Django">
          {rentabilidad && listaRentabilidad.length === 0 && <p className="helper">Todavía no existen obras para analizar.</p>}
          {!rentabilidad && <p className="helper">Sin datos de rentabilidad disponibles.</p>}
          {listaRentabilidad.map((o) => (
            <div className="list-row" key={o.id}>
              <div className="flex-grow">
                <strong>Obra #{o.id} · {o.tipo_servicio}</strong>
                <small>Presupuesto: {money(o.monto_presupuesto)} · Materiales: {money(o.costo_materiales)} · Horas: {money(o.costo_horas)}</small>
              </div>
              <span className="amount" style={{ color: Number(o.margen_neto) < 0 ? "#b32433" : undefined }}>
                {money(o.margen_neto)}
              </span>
            </div>
          ))}
          {rentabilidad && rentabilidad.count > listaRentabilidad.length && <p className="helper">Solo se muestra la primera página de obras.</p>}
        </DataCard>
      </div>
    </div>
  );
}