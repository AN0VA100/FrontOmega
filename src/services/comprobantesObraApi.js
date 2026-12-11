import { apiClient } from './apiClient';
import { MAX_COMPROBANTE, prepararArchivoParaSubir, validarArchivo } from '../utils/sanitize';

export function validarComprobanteLocal(archivo) {
  return validarArchivo(archivo, { maxBytes: MAX_COMPROBANTE, pdf: true });
}

export function abrirComprobanteRuta(rutaComprobante) {
  const ruta = String(rutaComprobante || "").trim();
  if (!ruta) {
    throw new Error("Este gasto no tiene una ruta o enlace de comprobante registrado.");
  }
  if (/^https?:\/\//i.test(ruta)) {
    window.open(ruta, "_blank", "noopener,noreferrer");
    return;
  }
  throw new Error(`Referencia registrada: ${ruta}`);
}

/** Sube un comprobante real (imagen comprimida en canvas o PDF, máx. 5 MB) y devuelve su URL. */
export async function subirComprobanteArchivo(archivo) {
  const { blob, nombre } = await prepararArchivoParaSubir(archivo, { maxBytes: MAX_COMPROBANTE, pdf: true });
  const data = new FormData();
  data.append('archivo', blob, nombre);
  const response = await apiClient.post('obras/gastos/comprobante/', data, { timeout: 60000 });
  return response.data.url;
}

export async function subirComprobanteGasto(gastoId, archivo) {
  const error = await validarComprobanteLocal(archivo);
  if (error) throw new Error(error);
  const data = new FormData();
  data.append('comprobante', archivo);
  const response = await apiClient.post(`obras/gastos/${encodeURIComponent(gastoId)}/comprobante/`, data, {
    timeout: 60000,
  });
  return response.data;
}

export async function descargarComprobanteGasto(gastoId) {
  const { data } = await apiClient.get(`obras/gastos/${encodeURIComponent(gastoId)}/comprobante/`, {
    responseType: 'blob', timeout: 30000,
  });
  const tipo = data.type;
  const extension = tipo.includes('pdf') ? 'pdf' : tipo.includes('png') ? 'png' :
    tipo.includes('webp') ? 'webp' : 'jpg';
  const url = URL.createObjectURL(data);
  try {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `comprobante-gasto-${gastoId}.${extension}`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
