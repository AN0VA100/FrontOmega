import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Stat, Tag, DataCard } from "./ui";
import { money, nfmt } from "./data";
import { getDashboardKPIs, getAlertasStock } from "./services/dashboardApi";
import { getArticulos } from "./services/logisticaApi";
import { getObras } from "./services/obrasApi";
import WidgetVencimientos from "./components/finanzas/WidgetVencimientos";

const SIN_DATOS = { kpis: null, inventario: null, obras: null, alertas: null };
const PERFILES_FINANCIEROS = ["Administrador General", "Administración", "Administración / Finanzas"];

function listado(respuesta) {
  if (Array.isArray(respuesta)) return { items: respuesta, total: respuesta.length };
  if (Array.isArray(respuesta?.results)) {
    const cantidad = Number(respuesta.count);
    return { items: respuesta.results, total: Number.isFinite(cantidad) ? cantidad : respuesta.results.length };
  }
  throw new Error("El servidor devolvió información que no se pudo interpretar.");
}

function mensajeError(error) {
  if (error?.response?.status === 401) return "Tu sesión venció. Inicia sesión nuevamente.";
  if (error?.response?.status === 403) return "No tienes permiso para consultar estos datos.";
  const detalle = error?.response?.data?.detail;
  if (typeof detalle === "string") return detalle;
  return error?.message || "No fue posible consultar los datos.";
}

function cantidad(valor) {
  return valor == null || !Number.isFinite(Number(valor)) ? "—" : nfmt(Number(valor));
}

function estadoObras(agrupadas) {
  if (!agrupadas || typeof agrupadas !== "object") return null;
  return Number(agrupadas["En proceso"] ?? 0);
}

export default function DashboardReal({ role, go }) {
  const [datos, setDatos] = useState(SIN_DATOS);
  const [errores, setErrores] = useState({});
  const [cargando, setCargando] = useState(true);
  const [mostrarTodasObras, setMostrarTodasObras] = useState(false);
  const [mostrarTodoStock, setMostrarTodoStock] = useState(false);
  const perfilFinanciero = PERFILES_FINANCIEROS.includes(role);

  const actualizar = useCallback(async () => {
    setCargando(true);
    const consultas = {
      kpis: getDashboardKPIs,
      inventario: getArticulos,
      obras: getObras,
      alertas: getAlertasStock,
    };
    const nombres = Object.keys(consultas);
    const resultados = await Promise.allSettled(nombres.map((nombre) => consultas[nombre]()));
    const nuevosDatos = {};
    const nuevosErrores = {};
    resultados.forEach((resultado, indice) => {
      const nombre = nombres[indice];
      if (resultado.status === "rejected") {
        nuevosDatos[nombre] = null;
        nuevosErrores[nombre] = mensajeError(resultado.reason);
        return;
      }
      try {
        nuevosDatos[nombre] = nombre === "kpis" ? resultado.value : listado(resultado.value);
      } catch (error) {
        nuevosDatos[nombre] = null;
        nuevosErrores[nombre] = mensajeError(error);
      }
    });
    setDatos(nuevosDatos);
    setErrores(nuevosErrores);
    setCargando(false);
  }, []);

  useEffect(() => {
    actualizar();
  }, [actualizar]);

  const kpis = datos.kpis;
  const obras = useMemo(
    () =>
      [...(datos.obras?.items ?? [])].sort((a, b) => {
        const cmpFecha = String(b.fecha_creacion || "").localeCompare(String(a.fecha_creacion || ""));
        return cmpFecha !== 0 ? cmpFecha : Number(b.id) - Number(a.id);
      }),
    [datos.obras]
  );
  const obrasActivas =
    estadoObras(kpis?.obras_por_estado) ??
    (datos.obras && datos.obras.total === datos.obras.items.length
      ? datos.obras.items.filter((o) => o.estado === "En proceso").length
      : null);
  const alertasStock = datos.alertas?.items ?? [];
  const cantidadStockCritico = kpis?.alertas_stock_critico ?? datos.alertas?.total ?? null;
  const hayDatos = Object.values(datos).some((valor) => valor !== null);

  return (
    <div className="omega-inicio">
      <div className="page-head">
        <div>
          <h2 className="page-title">Inicio</h2>
          <p className="page-description">Resumen de las operaciones y asuntos que requieren atención.</p>
        </div>
        <div className="page-actions">
          <button className="btn ghost" type="button" onClick={actualizar} disabled={cargando}>
            {cargando ? "Actualizando..." : "Actualizar resumen"}
          </button>
        </div>
      </div>

      {cargando && <p className="helper" role="status">Actualizando la información de la empresa...</p>}
      {!cargando && Object.keys(errores).length > 0 && (
        <div className="card omega-inicio-errores" role="alert">
          <strong>No se pudo actualizar toda la información.</strong>
          <p className="helper">Los indicadores sin datos aparecen como «—»; no se reemplazan por cero.</p>
          {Object.entries(errores).map(([seccion, error]) => (
            <p key={seccion} className="omega-inicio-error-detalle">
              {({ kpis: "Indicadores", inventario: "Inventario", obras: "Obras", alertas: "Stock" })[seccion] || seccion}: {error}
            </p>
          ))}
        </div>
      )}

      <div className="stat-grid omega-inicio-indicadores">
        <Stat title="Obras en ejecución" value={cantidad(obrasActivas)} meta="Trabajos actualmente en proceso" icon="♧" accent="#12a278" tint="#e7f8ee" />
        <Stat title="Stock crítico" value={cantidad(cantidadStockCritico)} meta="Materiales que requieren revisión" icon="!" accent="#ec9a25" tint="#fff2df" />
        <Stat title="Artículos registrados" value={datos.inventario ? cantidad(datos.inventario.total) : "—"} meta="Artículos de inventario" icon="▣" />
        {perfilFinanciero && (
          <Stat
            title="Compras del mes"
            value={kpis?.compras_del_mes != null ? money(kpis.compras_del_mes) : "—"}
            meta="Valor registrado en compras; no es utilidad"
            icon="$"
            accent="#8467e8"
            tint="#f0eafa"
          />
        )}
      </div>

      {perfilFinanciero && <WidgetVencimientos go={go} />}

      <div className="omega-inicio-secciones">
        <DataCard title="Materiales que requieren atención" sub="Solo artículos en o bajo su stock mínimo">
          {!datos.alertas && <p className="helper">No se pudo consultar el estado del stock.</p>}
          {datos.alertas && alertasStock.length === 0 && <p className="helper omega-inicio-vacio">No hay alertas de stock en este momento.</p>}
          {alertasStock.slice(0, mostrarTodoStock ? alertasStock.length : 3).map((articulo) => (
            <div className="list-row" key={articulo.id}>
              <span className="row-icon">!</span>
              <div className="flex-grow">
                <strong>{articulo.nombre || articulo.codigo_interno || `Artículo #${articulo.id}`}</strong>
                <small>Disponible: {cantidad(articulo.stock_disponible)} · mínimo: {cantidad(articulo.stock_minimo)}</small>
              </div>
              <Tag value="Crítico" />
            </div>
          ))}
          <div className="omega-inicio-acciones">
            {alertasStock.length > 3 && (
              <button className="btn ghost" type="button" onClick={() => setMostrarTodoStock((valor) => !valor)}>
                {mostrarTodoStock ? "Ver menos" : `Ver las ${alertasStock.length} alertas`}
              </button>
            )}
            <button className="btn subtle" type="button" onClick={() => go("inventory")}>Ir a Inventario</button>
          </div>
        </DataCard>

        <DataCard title="Obras recientes" sub="Últimos trabajos registrados">
          {!datos.obras && <p className="helper">No se pudo consultar el listado de obras.</p>}
          {datos.obras && obras.length === 0 && <p className="helper omega-inicio-vacio">Todavía no hay obras registradas.</p>}
          {obras.slice(0, mostrarTodasObras ? obras.length : 3).map((obra) => (
            <div className="list-row" key={obra.id}>
              <span className="row-icon">♧</span>
              <div className="flex-grow">
                <strong>{obra.tipo_servicio || `Obra #${obra.id}`}</strong>
                <small>Obra #{obra.id} · {obra.fecha_creacion || "Fecha no disponible"}</small>
              </div>
              <Tag value={obra.estado || "Sin estado"} />
            </div>
          ))}
          <div className="omega-inicio-acciones">
            {obras.length > 3 && (
              <button className="btn ghost" type="button" onClick={() => setMostrarTodasObras((valor) => !valor)}>
                {mostrarTodasObras ? "Ver menos" : "Ver más obras"}
              </button>
            )}
            <button className="btn subtle" type="button" onClick={() => go("works")}>Ir a Obras</button>
          </div>
        </DataCard>
      </div>

      {perfilFinanciero && (
        <div className="omega-inicio-nota helper">
          Los documentos de compra, presupuestos y saldos no equivalen a la ganancia neta de la empresa.
          Para revisar cobros y presupuestos, entra a Clientes y Finanzas.
        </div>
      )}
      {!cargando && !hayDatos && <p className="helper">Comprueba tu conexión y vuelve a actualizar.</p>}
    </div>
  );
}