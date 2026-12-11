import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  getProveedores,
  createProveedor,
  getDocumentos,
  createDocumento,
} from "./services/comprasApi";
import { getArticulos } from "./services/logisticaApi";
import PagosComprasPanel from "./components/compras/PagosComprasPanel";
import "./compras-pestanas-fase6d.css";

function fechaLocalISO() {
  const hoy = new Date();
  const yyyy = hoy.getFullYear();
  const mm = String(hoy.getMonth() + 1).padStart(2, "0");
  const dd = String(hoy.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getError(error) {
  const data = error.response?.data;

  if (typeof data === "string") return data;
  if (data?.detail) return String(data.detail);

  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([campo, mensajes]) => {
        const texto = Array.isArray(mensajes) ? mensajes.join(", ") : String(mensajes);
        return `${campo}: ${texto}`;
      })
      .join(" | ");
  }

  return error.message || "Error de conexión.";
}

function crearLineaFactura(uid) {
  return {
    uid,
    id_articulo: "",
    cantidad: "1",
    costo_base: "1000",
    descuento_1: "0",
    descuento_2: "0",
    descuento_3: "0",
  };
}

export default function PurchasesReal() {
  const [seccionCompras, setSeccionCompras] = useState("documentos");
  const [buscarProveedor, setBuscarProveedor] = useState("");
  const [buscarDocumento, setBuscarDocumento] = useState("");
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [documentos, setDocumentos] = useState([]);
  const [loadingDocumentos, setLoadingDocumentos] = useState(true);
  const [errorDocumentos, setErrorDocumentos] = useState("");

  const [articulos, setArticulos] = useState([]);
  const [loadingArticulos, setLoadingArticulos] = useState(true);
  const [savingDocumento, setSavingDocumento] = useState(false);
  const [showDocumentoForm, setShowDocumentoForm] = useState(false);
  const siguienteLineaId = useRef(1);
  const [lineasFactura, setLineasFactura] = useState([crearLineaFactura(1)]);

  const cargarProveedores = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getProveedores();
      const lista = Array.isArray(data) ? data : data.results || [];
      setProveedores(lista);
    } catch (err) {
      setError(getError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const cargarDocumentos = useCallback(async () => {
    setLoadingDocumentos(true);
    setErrorDocumentos("");
    try {
      const data = await getDocumentos();
      const lista = Array.isArray(data) ? data : data.results || [];
      setDocumentos(lista);
    } catch (err) {
      setErrorDocumentos(getError(err));
    } finally {
      setLoadingDocumentos(false);
    }
  }, []);

  const cargarArticulos = useCallback(async () => {
    setLoadingArticulos(true);
    try {
      const data = await getArticulos();
      const lista = Array.isArray(data) ? data : data.results || [];
      setArticulos(lista);
    } catch (err) {
      setError(getError(err));
    } finally {
      setLoadingArticulos(false);
    }
  }, []);

  useEffect(() => {
    cargarProveedores();
  }, [cargarProveedores]);

  useEffect(() => {
    cargarDocumentos();
  }, [cargarDocumentos]);

  useEffect(() => {
    cargarArticulos();
  }, [cargarArticulos]);

  function agregarLineaFactura() {
    const uid = ++siguienteLineaId.current;
    setLineasFactura((lineas) => [...lineas, crearLineaFactura(uid)]);
  }

  function actualizarLineaFactura(uid, campo, valor) {
    setLineasFactura((lineas) =>
      lineas.map((linea) => (linea.uid === uid ? { ...linea, [campo]: valor } : linea))
    );
  }

  function eliminarLineaFactura(uid) {
    setLineasFactura((lineas) =>
      lineas.length > 1 ? lineas.filter((linea) => linea.uid !== uid) : lineas
    );
  }

  async function handleCreateProveedor(event) {
    event.preventDefault();
    if (saving) return;

    const formulario = event.currentTarget;
    const form = new FormData(formulario);

    const payload = {
      rut: String(form.get("rut") || "").trim().toUpperCase(),
      razon_social: String(form.get("razon_social") || "").trim(),
      direccion: String(form.get("direccion") || "").trim(),
      banco: String(form.get("banco") || "").trim(),
      tipo_cuenta: String(form.get("tipo_cuenta") || "").trim(),
      numero_cuenta: String(form.get("numero_cuenta") || "").trim(),
      email_pagos: String(form.get("email_pagos") || "").trim(),
    };

    if (!payload.rut || !payload.razon_social || !payload.direccion) {
      setError("Completa el RUT, la razón social y la dirección.");
      return;
    }

    if (!/^\d{7,8}-[\dK]$/.test(payload.rut)) {
      setError("El RUT debe tener formato 12345678-9.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      await createProveedor(payload);
      formulario.reset();
      setShowForm(false);
      await cargarProveedores();
      setSuccess(`Proveedor "${payload.razon_social}" registrado correctamente.`);
    } catch (err) {
      setError(getError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateDocumento(event) {
    event.preventDefault();
    if (savingDocumento) return;

    const formulario = event.currentTarget;
    const form = new FormData(formulario);
    const proveedorId = Number(form.get("id_proveedor"));
    const tipoDocumento = String(form.get("tipo_documento") || "Factura");
    const descuentosGenerales = Number(form.get("descuentos_generales") || 0);
    const descuentoAnticipado = Number(form.get("descuento_pago_anticipado") || 0);
    const folio = String(form.get("folio") || "").trim();
    const fechaIngreso = String(form.get("fecha_ingreso") || "");
    const fechaVencimiento = String(form.get("fecha_vencimiento") || "").trim();

    if (
      !Number.isInteger(proveedorId) ||
      proveedorId <= 0 ||
      !["Factura", "Boleta"].includes(tipoDocumento) ||
      !folio ||
      !fechaIngreso ||
      !Number.isSafeInteger(descuentosGenerales) ||
      descuentosGenerales < 0 ||
      !Number.isSafeInteger(descuentoAnticipado) ||
      descuentoAnticipado < 0
    ) {
      setError("Revisa el proveedor, tipo de documento, folio, fecha y descuentos generales.");
      return;
    }

    const detalles = [];
    for (const [indice, linea] of lineasFactura.entries()) {
      const idArticulo = Number(linea.id_articulo);
      const cantidad = Number(linea.cantidad);
      const costoBase = Number(linea.costo_base);
      const descuentos = [1, 2, 3].map((n) => Number(linea[`descuento_${n}`]));

      if (
        !Number.isInteger(idArticulo) ||
        idArticulo <= 0 ||
        !Number.isFinite(cantidad) ||
        cantidad <= 0 ||
        cantidad > 99999999.99 ||
        Math.abs(cantidad * 100 - Math.round(cantidad * 100)) > 0.000001 ||
        !Number.isSafeInteger(costoBase) ||
        costoBase < 0 ||
        descuentos.some((d) => !Number.isFinite(d) || d < 0 || d > 100)
      ) {
        setError(`Revisa artículo, cantidad, costo y descuentos de la línea ${indice + 1}.`);
        return;
      }

      detalles.push({
        id_articulo: idArticulo,
        cantidad: cantidad.toFixed(2),
        costo_base: costoBase,
        descuento_1: (descuentos[0] / 100).toFixed(4),
        descuento_2: (descuentos[1] / 100).toFixed(4),
        descuento_3: (descuentos[2] / 100).toFixed(4),
      });
    }

    const ids = detalles.map((detalle) => detalle.id_articulo);
    if (new Set(ids).size !== ids.length) {
      setError(
        "Cada artículo debe aparecer una sola vez en el documento. Ajusta la cantidad de su línea."
      );
      return;
    }

    const payload = {
      id_proveedor: proveedorId,
      tipo_documento: tipoDocumento,
      folio,
      fecha_ingreso: fechaIngreso,
      fecha_vencimiento: fechaVencimiento || null,
      descuentos_generales: descuentosGenerales,
      descuento_pago_anticipado: descuentoAnticipado,
      detalles,
    };

    setSavingDocumento(true);
    setError("");
    setSuccess("");

    try {
      const documento = await createDocumento(payload);
      setShowDocumentoForm(false);
      setLineasFactura([crearLineaFactura(++siguienteLineaId.current)]);
      setSuccess(
        `${tipoDocumento} #${documento.id} registrada con ${detalles.length} artículo(s).`
      );
      await Promise.all([cargarDocumentos(), cargarArticulos()]);
    } catch (err) {
      setError(getError(err));
    } finally {
      setSavingDocumento(false);
    }
  }

  const proveedoresFiltrados = proveedores.filter((p) =>
    [p.razon_social, p.rut, p.direccion].some((valor) =>
      String(valor || "")
        .toLocaleLowerCase("es-CL")
        .includes(buscarProveedor.toLocaleLowerCase("es-CL").trim())
    )
  );
  const documentosFiltrados = documentos.filter((d) => {
    const proveedor = proveedores.find((p) => Number(p.id) === Number(d.id_proveedor));
    return [d.folio, d.tipo_documento, proveedor?.razon_social].some((valor) =>
      String(valor || "")
        .toLocaleLowerCase("es-CL")
        .includes(buscarDocumento.toLocaleLowerCase("es-CL").trim())
    );
  });

  return (
    <div>
      <div className="page-head">
        <div>
          <h2 className="page-title">Compras y proveedores</h2>
          <p className="page-description">
            Consulta facturas, registra pagos y administra proveedores desde una sola pantalla.
          </p>
        </div>
      </div>
      <div className="omega-compras-tabs" role="tablist" aria-label="Secciones de compras">
        {[
          ["documentos", "Documentos"],
          ["pagos", "Pagos a proveedores"],
          ["proveedores", "Proveedores"],
        ].map(([clave, etiqueta]) => (
          <button
            key={clave}
            type="button"
            role="tab"
            className="omega-compras-tab"
            aria-selected={seccionCompras === clave}
            onClick={() => {
              setSeccionCompras(clave);
              setError("");
              setSuccess("");
              if (clave === "documentos" || clave === "pagos") {
                cargarDocumentos();
              }
            }}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {error && (
        <div className="card">
          <p role="alert" style={{ color: "#b32433" }}>
            Error: {error}
          </p>
        </div>
      )}

      {success && (
        <div className="card">
          <p role="status" style={{ color: "#11996f" }}>
            {success}
          </p>
        </div>
      )}

      {seccionCompras === "proveedores" && showForm && (
        <div className="card">
          <h3>Registrar nuevo proveedor</h3>

          <form onSubmit={handleCreateProveedor}>
            <div className="form-grid">
              <div className="form-field">
                <label>RUT *</label>
                <input
                  className="form-control"
                  name="rut"
                  placeholder="12345678-9"
                  maxLength={12}
                  required
                />
              </div>

              <div className="form-field">
                <label>Razón social *</label>
                <input
                  className="form-control"
                  name="razon_social"
                  placeholder="Nombre de la empresa"
                  maxLength={200}
                  required
                />
              </div>

              <div className="form-field">
                <label>Dirección *</label>
                <input
                  className="form-control"
                  name="direccion"
                  placeholder="Dirección del proveedor"
                  maxLength={250}
                  required
                />
              </div>

              <div className="form-field">
                <label>Correo de pagos</label>
                <input
                  className="form-control"
                  type="email"
                  name="email_pagos"
                  placeholder="pagos@empresa.cl"
                />
              </div>

              <div className="form-field">
                <label>Banco *</label>
                <input
                  className="form-control"
                  name="banco"
                  placeholder="Banco"
                  maxLength={100}
                  required
                />
              </div>

              <div className="form-field">
                <label>Tipo de cuenta *</label>
                <select className="form-control" name="tipo_cuenta" defaultValue="" required>
                  <option value="" disabled>
                    Selecciona tipo de cuenta
                  </option>
                  <option value="Corriente">Cuenta corriente</option>
                  <option value="Vista">Cuenta vista</option>
                  <option value="Ahorro">Cuenta de ahorro</option>
                </select>
              </div>

              <div className="form-field">
                <label>Número de cuenta *</label>
                <input
                  className="form-control"
                  name="numero_cuenta"
                  placeholder="Número de cuenta bancaria"
                  maxLength={50}
                  required
                />
              </div>
            </div>

            <p className="helper">Los campos marcados con * son obligatorios.</p>

            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? "Guardando..." : "Guardar proveedor"}
            </button>
          </form>
        </div>
      )}

      {seccionCompras === "proveedores" && (
        <div className="card">
          <div className="omega-compras-seccion-acciones">
            <h3>Proveedores</h3>
            <div className="omega-compras-acciones">
              <button
                className="btn ghost"
                type="button"
                disabled={loading}
                onClick={cargarProveedores}
              >
                {loading ? "Actualizando..." : "Actualizar proveedores"}
              </button>
              <button
                className="btn primary"
                type="button"
                disabled={saving}
                onClick={() => {
                  setShowForm((actual) => !actual);
                  setError("");
                  setSuccess("");
                }}
              >
                {showForm ? "Cancelar" : "+ Nuevo proveedor"}
              </button>
            </div>
          </div>
          <p className="omega-compras-descripcion">
            Consulta proveedores o registra uno nuevo cuando lo necesites.
          </p>
          <input
            className="form-control omega-compras-busqueda"
            type="search"
            aria-label="Buscar proveedor"
            placeholder="Buscar proveedor por nombre, RUT o dirección"
            value={buscarProveedor}
            onChange={(e) => setBuscarProveedor(e.target.value)}
          />

          {loading && <p>Cargando proveedores...</p>}

          {!loading && !error && (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>RUT</th>
                    <th>Razón social</th>
                    <th>Dirección</th>
                    <th>Correo de pagos</th>
                  </tr>
                </thead>

                <tbody>
                  {proveedoresFiltrados.map((proveedor) => (
                    <tr key={proveedor.id}>
                      <td>{proveedor.id}</td>
                      <td>{proveedor.rut}</td>
                      <td>{proveedor.razon_social}</td>
                      <td>{proveedor.direccion}</td>
                      <td>{proveedor.email_pagos || "Sin correo"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {proveedores.length === 0 && <p>No hay proveedores registrados todavía.</p>}
              {proveedores.length > 0 && proveedoresFiltrados.length === 0 && (
                <p>No se encontraron proveedores con esa búsqueda.</p>
              )}
            </div>
          )}
        </div>
      )}

      {seccionCompras === "documentos" && (
        <div className="card">
          <div className="page-heading">
            <div>
              <h3>Documentos de compra</h3>
              <p>Consulta tus documentos de compra y registra nuevas facturas o boletas.</p>
            </div>

            <div className="top-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={cargarDocumentos}
                disabled={loadingDocumentos}
              >
                Actualizar documentos
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (showDocumentoForm) {
                    setLineasFactura([crearLineaFactura(++siguienteLineaId.current)]);
                  }
                  setShowDocumentoForm(!showDocumentoForm);
                  setError("");
                  setSuccess("");
                }}
              >
                {showDocumentoForm ? "Cancelar" : "+ Registrar documento"}
              </button>
            </div>
          </div>

          {showDocumentoForm && (
            <div>
              <h3>Nuevo documento de compra</h3>
              <p className="helper">
                Puedes agregar varios artículos. Al guardar, Django actualizará el stock y el
                Cardex automáticamente.
              </p>

              <form onSubmit={handleCreateDocumento}>
                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="compra-proveedor">Proveedor *</label>
                    <select
                      id="compra-proveedor"
                      className="form-control"
                      name="id_proveedor"
                      defaultValue=""
                      required
                    >
                      <option value="" disabled>
                        Selecciona un proveedor
                      </option>
                      {proveedores.map((proveedor) => (
                        <option key={proveedor.id} value={proveedor.id}>
                          {proveedor.razon_social} ({proveedor.rut})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="compra-tipo">Tipo de documento *</label>
                    <select
                      id="compra-tipo"
                      className="form-control"
                      name="tipo_documento"
                      defaultValue="Factura"
                      required
                    >
                      <option value="Factura">Factura</option>
                      <option value="Boleta">Boleta</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="compra-folio">Folio *</label>
                    <input
                      id="compra-folio"
                      className="form-control"
                      name="folio"
                      placeholder="FAC-000123"
                      maxLength={50}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="compra-fecha">Fecha de ingreso *</label>
                    <input
                      id="compra-fecha"
                      className="form-control"
                      name="fecha_ingreso"
                      type="date"
                      defaultValue={fechaLocalISO()}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="compra-vencimiento">Fecha de vencimiento (opcional)</label>
                    <input
                      id="compra-vencimiento"
                      className="form-control"
                      name="fecha_vencimiento"
                      type="date"
                    />
                  </div>
                </div>

                <div className="page-heading" style={{ marginTop: 16 }}>
                  <div>
                    <h3>Artículos del documento ({lineasFactura.length})</h3>
                    <p className="helper">Cada línea puede tener un costo y descuentos diferentes.</p>
                  </div>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={agregarLineaFactura}
                    disabled={savingDocumento}
                  >
                    + Agregar artículo
                  </button>
                </div>

                {lineasFactura.map((linea, indice) => (
                  <div
                    key={linea.uid}
                    className="card"
                    style={{ background: "#f7faff", marginTop: 10, boxShadow: "none" }}
                  >
                    <div className="page-heading">
                      <h3>Artículo {indice + 1}</h3>
                      {lineasFactura.length > 1 && (
                        <button
                          className="btn danger"
                          type="button"
                          disabled={savingDocumento}
                          onClick={() => eliminarLineaFactura(linea.uid)}
                        >
                          Quitar artículo
                        </button>
                      )}
                    </div>
                    <div className="form-grid">
                      <div className="form-field">
                        <label htmlFor={`compra-articulo-${linea.uid}`}>
                          Artículo de inventario *
                        </label>
                        <select
                          id={`compra-articulo-${linea.uid}`}
                          className="form-control"
                          value={linea.id_articulo}
                          required
                          disabled={loadingArticulos}
                          onChange={(e) =>
                            actualizarLineaFactura(linea.uid, "id_articulo", e.target.value)
                          }
                        >
                          <option value="" disabled>
                            {loadingArticulos ? "Cargando artículos..." : "Selecciona un artículo"}
                          </option>
                          {articulos.map((articulo) => (
                            <option key={articulo.id} value={articulo.id}>
                              {articulo.codigo_interno} - {articulo.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-field">
                        <label htmlFor={`compra-cantidad-${linea.uid}`}>Cantidad *</label>
                        <input
                          id={`compra-cantidad-${linea.uid}`}
                          className="form-control"
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={linea.cantidad}
                          onChange={(e) =>
                            actualizarLineaFactura(linea.uid, "cantidad", e.target.value)
                          }
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor={`compra-costo-${linea.uid}`}>
                          Costo base unitario (CLP) *
                        </label>
                        <input
                          id={`compra-costo-${linea.uid}`}
                          className="form-control"
                          type="number"
                          min="0"
                          step="1"
                          required
                          value={linea.costo_base}
                          onChange={(e) =>
                            actualizarLineaFactura(linea.uid, "costo_base", e.target.value)
                          }
                        />
                      </div>
                      {[1, 2, 3].map((n) => (
                        <div className="form-field" key={n}>
                          <label htmlFor={`compra-desc-${n}-${linea.uid}`}>Descuento {n} (%)</label>
                          <input
                            id={`compra-desc-${n}-${linea.uid}`}
                            className="form-control"
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            required
                            value={linea[`descuento_${n}`]}
                            onChange={(e) =>
                              actualizarLineaFactura(linea.uid, `descuento_${n}`, e.target.value)
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="compra-general">Descuento general (CLP)</label>
                    <input
                      id="compra-general"
                      className="form-control"
                      name="descuentos_generales"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue="0"
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="compra-anticipado">
                      Descuento por pago anticipado (CLP)
                    </label>
                    <input
                      id="compra-anticipado"
                      className="form-control"
                      name="descuento_pago_anticipado"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue="0"
                      required
                    />
                  </div>
                </div>

                {proveedores.length === 0 && <p role="alert">Primero debes registrar un proveedor.</p>}
                {!loadingArticulos && articulos.length === 0 && (
                  <p role="alert">Primero debes crear un artículo en Inventario.</p>
                )}
                <button
                  className="btn primary"
                  type="submit"
                  disabled={
                    savingDocumento ||
                    loadingArticulos ||
                    loading ||
                    proveedores.length === 0 ||
                    articulos.length === 0
                  }
                >
                  {savingDocumento ? "Registrando documento..." : "Guardar documento"}
                </button>
              </form>
            </div>
          )}

          <div className="omega-compras-seccion-acciones" style={{ marginTop: 18 }}>
            <label htmlFor="compras-buscar-documento">Buscar documentos registrados</label>
            <span className="helper">
              {documentosFiltrados.length} de {documentos.length} documentos cargados
            </span>
          </div>
          <input
            id="compras-buscar-documento"
            className="form-control omega-compras-busqueda"
            type="search"
            placeholder="Buscar por folio, tipo o proveedor"
            value={buscarDocumento}
            onChange={(e) => setBuscarDocumento(e.target.value)}
          />

          {loadingDocumentos && <p>Cargando documentos...</p>}

          {errorDocumentos && (
            <p role="alert" style={{ color: "#b32433" }}>
              Error: {errorDocumentos}
            </p>
          )}

          {!loadingDocumentos && !errorDocumentos && (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tipo</th>
                    <th>Folio</th>
                    <th>Proveedor</th>
                    <th>Ingreso</th>
                    <th>Vencimiento</th>
                    <th>Total (CLP)</th>
                    <th>Estado pago</th>
                    <th>Artículos</th>
                  </tr>
                </thead>

                <tbody>
                  {documentosFiltrados.map((doc) => {
                    const proveedor = proveedores.find(
                      (p) => Number(p.id) === Number(doc.id_proveedor)
                    );

                    return (
                      <tr key={doc.id}>
                        <td>{doc.id}</td>
                        <td>{doc.tipo_documento}</td>
                        <td>{doc.folio}</td>
                        <td>{proveedor?.razon_social || `Proveedor #${doc.id_proveedor}`}</td>
                        <td>{doc.fecha_ingreso}</td>
                        <td>{doc.fecha_vencimiento || "—"}</td>
                        <td>${Number(doc.total_final || 0).toLocaleString("es-CL")}</td>
                        <td>
                          {{
                            PENDIENTE: "Pendiente",
                            ABONADA: "Abonada",
                            PAGADA: "Pagada",
                          }[doc.estado_pago] || doc.estado_pago || "Pendiente"}
                        </td>
                        <td>{doc.detalles?.length || 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {documentos.length === 0 && <p>No hay documentos de compra registrados todavía.</p>}
              {documentos.length > 0 && documentosFiltrados.length === 0 && (
                <p>No se encontraron documentos con esa búsqueda.</p>
              )}
            </div>
          )}
        </div>
      )}

      {seccionCompras === "pagos" && <PagosComprasPanel documentos={documentos} />}
    </div>
  );
}