// Mensaje seguro para el usuario: nunca expone HTML ni trazas del servidor.

const aplanar = (valor) => {
  if (Array.isArray(valor)) return valor.map(aplanar).filter(Boolean).join(", ");
  if (valor && typeof valor === "object") {
    return Object.entries(valor)
      .map(([campo, v]) => {
        const texto = aplanar(v);
        if (!texto) return "";
        return campo === "non_field_errors" ? texto : `${campo}: ${texto}`;
      })
      .filter(Boolean)
      .join(" · ");
  }
  return String(valor ?? "");
};

export function mensajeErrorHttp(error, fallback = "No fue posible completar la operación.") {
  const respuesta = error?.response;

  if (!respuesta) {
    if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT") {
      return "El servidor tardó demasiado (puede estar iniciándose). Revisa si se guardó antes de reintentar.";
    }
    if (error?.isAxiosError) return "No hay conexión con el servidor. Revisa tu red e inténtalo otra vez.";
    return error?.message || fallback;
  }

  const { status, data } = respuesta;
  if (status === 401) {
    return String(error.config?.url || "").includes("auth/login/")
      ? "Usuario o contraseña incorrectos."
      : "La sesión ha vencido. Inicia sesión nuevamente.";
  }
  if (status === 429) return "Demasiadas solicitudes. Espera unos minutos antes de volver a intentar.";
  if (status >= 500) return `El servidor tuvo un problema (error ${status}). Inténtalo en unos minutos.`;

  const esObjeto =
    data && typeof data === "object" && !(typeof Blob !== "undefined" && data instanceof Blob);
  if (status === 403) {
    return esObjeto && typeof data.detail === "string" && !/^you do not/i.test(data.detail)
      ? data.detail
      : "Tu perfil no tiene permiso para realizar esta operación.";
  }
  if (esObjeto) {
    // 422 de cierre de obra: { errores: [...] }
    const texto = aplanar(data.errores ?? data.detail ?? data);
    if (texto) return texto.slice(0, 550);
  }
  if (status === 404) return "El registro o servicio solicitado no existe.";
  return `${fallback} (error ${status})`;
}
