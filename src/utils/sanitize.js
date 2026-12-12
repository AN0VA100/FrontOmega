// Funciones puras de saneamiento y validación compartidas por los formularios.

export const MAX_CLP = 2147483647; // IntegerField de Django
export const MAX_PRECIO_NETO = 1800000000; // tope del backend (neto + IVA)
export const MAX_CANTIDAD = 99999999.99; // DecimalField(10, 2)
export const MIN_HORAS = 0.1;
export const MAX_HORAS = 24;
export const COSTO_HORA_REFERENCIA = 15000; // usado cuando el rol no puede ver costos
export const MB = 1024 * 1024;
export const MAX_COMPROBANTE = 5 * MB;
export const MAX_EVIDENCIA = 8 * MB;
export const PREFIJO_FIRMA = "data:image/png;base64,";
export const MAX_FIRMA_CHARS = 2000000;

/* ---------- Texto ---------- */

export function limpiarTexto(valor, max = 255) {
  return String(valor ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

export function limpiarMultilinea(valor, max = 2000) {
  return String(valor ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "")
    .trim()
    .slice(0, max)
    .trim();
}

export const filtrarRut = (valor) => String(valor ?? "").replace(/[^0-9kK.-]/g, "").slice(0, 12);
export const normalizarRut = (valor) => filtrarRut(valor).replace(/\./g, "").toUpperCase();
export const esRutValido = (rut) => /^\d{7,8}-[\dK]$/.test(rut);

export const filtrarTelefono = (valor) => {
  const texto = String(valor ?? "").replace(/[^\d+]/g, "");
  return (texto.startsWith("+") ? "+" : "") + texto.replace(/\+/g, "").slice(0, 20);
};

export const esEmailValido = (valor) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor) && valor.length <= 254;

// Enlace o ruta de comprobante: sin esquemas ejecutables ni caracteres de control.
export const esRutaSegura = (valor) =>
  !/[\u0000-\u001F\u007F]/.test(valor) && !/^\s*(javascript|data|vbscript):/i.test(valor);

// Para inputs no controlados o controlados: aplica un filtro mientras se escribe.
export const filtrarAlEscribir = (filtro, alCambiar) => (event) => {
  const limpio = filtro(event.target.value);
  if (limpio !== event.target.value) event.target.value = limpio;
  alCambiar?.(limpio);
};

/* ---------- Números ---------- */

const sanearNumero = (valor, decimales, max) => {
  const texto = String(valor ?? "");
  if (!/^\d*([.,]\d*)?$/.test(texto)) return "";
  const [entero, fraccion] = texto.split(/[.,]/);
  const limpio = decimales && fraccion !== undefined ? `${entero}.${fraccion.slice(0, decimales)}` : entero;
  return Number(limpio) > max ? String(max) : limpio;
};

export const sanearEntero = (valor, max = MAX_CLP) => sanearNumero(valor, 0, max);
export const sanearDecimal = (valor, max = MAX_CANTIDAD) => sanearNumero(valor, 2, max);

// Devuelven el número validado o null.
export function parseEntero(valor, { min = 0, max = MAX_CLP } = {}) {
  const texto = String(valor ?? "").trim();
  if (!/^\d+$/.test(texto)) return null;
  const numero = Number(texto);
  return numero >= min && numero <= max ? numero : null;
}

export function parseDecimal(valor, { min = 0.01, max = MAX_CANTIDAD } = {}) {
  const texto = String(valor ?? "").trim();
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(texto)) return null;
  const numero = Number(texto);
  return numero >= min && numero <= max ? numero : null;
}

export const parseHoras = (valor) => parseDecimal(valor, { min: MIN_HORAS, max: MAX_HORAS });

function propsNumero({ sanear, teclas, patronPegado, max, onValor }) {
  return {
    type: "number",
    onKeyDown: (event) => {
      if (!event.ctrlKey && !event.metaKey && teclas.includes(event.key)) event.preventDefault();
    },
    onWheel: (event) => event.currentTarget.blur(),
    onPaste: (event) => {
      if (!patronPegado.test(event.clipboardData.getData("text").trim())) event.preventDefault();
    },
    onDrop: (event) => event.preventDefault(),
    onChange: filtrarAlEscribir((valor) => sanear(valor, max), onValor),
  };
}

/** Montos CLP: enteros >= 0. Uso: <input {...propsEntero({ onValor: setX })} /> */
export const propsEntero = ({ max = MAX_CLP, onValor } = {}) => ({
  ...propsNumero({
    sanear: sanearEntero,
    teclas: ["-", "+", "e", "E", ".", ","],
    patronPegado: /^\d+$/,
    max,
    onValor,
  }),
  inputMode: "numeric",
  min: 0,
  step: 1,
  max,
});

/** Cantidades, horas y porcentajes: positivos con máximo 2 decimales. */
export const propsDecimal = ({ max = MAX_CANTIDAD, onValor } = {}) => ({
  ...propsNumero({
    sanear: sanearDecimal,
    teclas: ["-", "+", "e", "E"],
    patronPegado: /^\d+(\.\d{1,2})?$/,
    max,
    onValor,
  }),
  inputMode: "decimal",
  min: 0.01,
  step: 0.01,
  max,
});

export const propsHoras = (opciones = {}) => ({
  ...propsDecimal({ ...opciones, max: MAX_HORAS }),
  min: MIN_HORAS,
});

/* ---------- Archivos ---------- */

const FORMATOS = {
  "image/jpeg": { ext: /\.jpe?g$/i, firma: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: /\.png$/i, firma: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/webp": {
    ext: /\.webp$/i,
    firma: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
  "application/pdf": { ext: /\.pdf$/i, firma: (b) => String.fromCharCode(...b.slice(0, 4)) === "%PDF" },
};

/** Valida tamaño, extensión, MIME declarado y bytes reales. Devuelve "" si es válido. */
export async function validarArchivo(archivo, { maxBytes, pdf = false }) {
  if (!archivo || archivo.size <= 0) return "Selecciona un archivo válido.";
  if (archivo.size > maxBytes) return `El archivo debe pesar como máximo ${maxBytes / MB} MB.`;
  const formato = FORMATOS[archivo.type];
  const permitidos = pdf ? "JPG, PNG, WebP o PDF" : "JPG, PNG o WebP";
  if (!formato || (!pdf && archivo.type === "application/pdf") || !formato.ext.test(archivo.name)) {
    return `Formato no permitido. Usa ${permitidos}.`;
  }
  const bytes = new Uint8Array(await archivo.slice(0, 12).arrayBuffer());
  return formato.firma(bytes) ? "" : "El contenido del archivo no corresponde a su formato.";
}

export const MAX_LADO_IMAGEN = 1920;
export const CALIDAD_JPEG = 0.8;

/** Redimensiona (lado mayor <= maxLado) y recomprime a JPEG en <canvas>. Devuelve un Blob. */
export function comprimirImagen(archivo, { maxLado = MAX_LADO_IMAGEN, calidad = CALIDAD_JPEG } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
        const ancho = Math.max(1, Math.round(img.width * escala));
        const alto = Math.max(1, Math.round(img.height * escala));
        const canvas = document.createElement("canvas");
        canvas.width = ancho;
        canvas.height = alto;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; // PNG/WebP con transparencia -> fondo blanco en JPEG
        ctx.fillRect(0, 0, ancho, alto);
        ctx.drawImage(img, 0, 0, ancho, alto);
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo procesar la imagen."))),
          "image/jpeg",
          calidad
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Archivo de imagen no válido."));
    };
    img.src = url;
  });
}

/**
 * Valida tipo real -> comprime imágenes en canvas -> valida el peso del resultado.
 * Los PDF (si pdf=true) no se comprimen y se validan por peso directamente.
 * Devuelve { blob, nombre }; lanza Error con mensaje claro si no es válido.
 */
export async function prepararArchivoParaSubir(archivo, { maxBytes, pdf = false }) {
  const problema = await validarArchivo(archivo, { maxBytes: Infinity, pdf });
  if (problema) throw new Error(problema);

  let blob = archivo;
  let nombre = archivo.name;
  if (archivo.type !== "application/pdf") {
    blob = await comprimirImagen(archivo);
    nombre = `${archivo.name.replace(/\.[^.]+$/, "") || "imagen"}.jpg`;
  }
  if (blob.size <= 0 || blob.size > maxBytes) {
    throw new Error(`El archivo debe pesar como máximo ${maxBytes / MB} MB (incluso tras comprimirlo).`);
  }
  return { blob, nombre };
}

/** Solo {tarea, realizado}, máximo 50 elementos (contrato de HojaServicio.checklist). */
export const sanearChecklist = (items = []) =>
  items
    .map((i) => ({ tarea: limpiarTexto(i?.tarea, 200), realizado: i?.realizado === true }))
    .filter((i) => i.tarea)
    .slice(0, 50);

/* ---------- Cola offline ---------- */

const exigir = (condicion, mensaje) => {
  if (!condicion) throw new Error(mensaje);
};
const idPositivo = (valor) => parseEntero(valor, { min: 1 });

/** Reconstruye el payload con solo los campos del contrato; lanza si es inválido. */
export function validarOperacionOffline(tipo, payload, fotoBlob = null) {
  const idObra = idPositivo(payload?.id_obra);
  exigir(idObra, "La obra seleccionada no es válida.");

  if (tipo === "EGRESO_MATERIAL") {
    const idArticulo = idPositivo(payload.id_articulo);
    const cantidad = parseDecimal(payload.cantidad);
    const precio = parseEntero(payload.precio_unitario);
    exigir(idArticulo, "Selecciona un artículo válido.");
    exigir(cantidad, "La cantidad debe ser mayor a 0, con máximo 2 decimales.");
    exigir(precio !== null, "El precio del artículo no es válido.");
    return {
      id_articulo: idArticulo,
      id_obra: idObra,
      tipo_movimiento: "Egreso",
      cantidad: cantidad.toFixed(2),
      precio_unitario: precio,
    };
  }

  if (tipo === "HORAS_TRABAJADAS") {
    const idTecnico = idPositivo(payload.id_tecnico);
    const horas = parseHoras(payload.cantidad_horas);
    exigir(idTecnico, "No se identificó al técnico.");
    exigir(horas, `Las horas deben estar entre ${MIN_HORAS} y ${MAX_HORAS}.`);
    // costo_hora se omite a propósito: el servidor lo resuelve desde la obra.
    return { id_obra: idObra, id_tecnico: idTecnico, cantidad_horas: horas.toFixed(2) };
  }

  if (tipo === "HOJA_SERVICIO") {
    const firma = String(payload.firma_canvas_base64 || "");
    exigir(
      firma.startsWith(PREFIJO_FIRMA) && firma.length > PREFIJO_FIRMA.length && firma.length <= MAX_FIRMA_CHARS,
      "La firma no es válida. Límpiala y vuelve a firmar."
    );
    if (fotoBlob) {
      exigir(
        fotoBlob.size > 0 && fotoBlob.size <= MAX_EVIDENCIA && /^image\/(jpeg|png|webp)$/.test(fotoBlob.type),
        "La fotografía debe ser JPG, PNG o WebP de máximo 8 MB."
      );
    }
    return {
      id_obra: idObra,
      ruta_fotografia: payload.ruta_fotografia || null,
      firma_canvas_base64: firma,
      estado_firma: true,
      ...(payload.observaciones ? { observaciones: limpiarMultilinea(payload.observaciones, 2000) } : {}),
      ...(payload.checklist?.length ? { checklist: sanearChecklist(payload.checklist) } : {}),
    };
  }

  if (tipo === "SOLICITUD_PRESUPUESTO") {
    const descripcion = limpiarMultilinea(payload.descripcion, 2000);
    exigir(descripcion.length >= 15, "Describe el trabajo con al menos 15 caracteres.");
    return { id_obra: idObra, descripcion };
  }

  throw new Error("Tipo de operación offline desconocido.");
}
