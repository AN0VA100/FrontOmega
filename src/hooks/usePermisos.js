import { useCallback, useEffect, useState } from 'react';
import { getMisPermisos } from '../services/permisosApi';
import { useAuthStore } from '../stores/useAuthStore';

const AG = 'Administrador General';
const AD = 'Administración';
const BO = 'Bodega/Logística';
const SU = 'Supervisor de Obras';
const CO = 'Consulta';

// Respaldo mientras no responde el servidor (que es quien realmente autoriza).
const POR_DEFECTO = {
  'articulos.editar': [AG, AD, BO],
  'cardex.registrar': [AG, BO],
  'mermas.ver': [AG, AD, BO, SU, CO],
  'mermas.registrar': [AG, BO],
  'mermas.resolver': [AG, SU],
  'cambios.registrar': [AG, BO],
  'conteos.ver': [AG, AD, BO, SU, CO],
  'conteos.registrar': [AG, BO],
  'compras.registrar': [AG, AD, BO],
  'auditoria.ver': [AG, AD],
  'reportes.ver': [AG, AD, BO, SU, CO],
  'solicitudes.gestionar': [AG, AD, SU],
};

export function usePermisos() {
  const session = useAuthStore((s) => s.session);
  const rol = session?.nombre_rol || session?.claims?.nombre_rol || '';
  const [acciones, setAcciones] = useState(null);

  useEffect(() => {
    let vigente = true;
    setAcciones(null);
    if (!rol) return undefined;
    getMisPermisos()
      .then((d) => vigente && Array.isArray(d?.acciones) && setAcciones(d.acciones))
      .catch(() => {});
    return () => { vigente = false; };
  }, [rol]);

  const puede = useCallback(
    (codigo) => (acciones ? acciones.includes(codigo) : (POR_DEFECTO[codigo] || []).includes(rol)),
    [acciones, rol],
  );
  return { puede, rol };
}
