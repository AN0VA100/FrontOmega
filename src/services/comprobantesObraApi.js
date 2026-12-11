import { apiClient } from './apiClient';

export function validarComprobanteLocal(archivo) {
  if (!archivo) return "Selecciona una foto o un PDF.";
  if (archivo.size <= 0 || archivo.size > 5 * 1024 * 1024) {
    return "El archivo debe pesar como máximo 5 MB.";
  }
  if (!/\.(jpe?g|png|webp|pdf)$/i.test(archivo.name)) {
    return "Solo JPG, PNG, WebP o PDF.";
  }
  return "";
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

export async function subirComprobanteGasto(gastoId, archivo) {
  const error = validarComprobanteLocal(archivo);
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
