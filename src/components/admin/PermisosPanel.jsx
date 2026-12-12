import React, { useEffect, useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { cambiarPermiso, getMatrizPermisos } from '../../services/permisosApi';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import Mensajes from '../Mensajes';

export default function PermisosPanel() {
  const [matriz, setMatriz] = useState(null);
  const accion = useAccion();
  const { setError } = accion;

  useEffect(() => {
    getMatrizPermisos().then(setMatriz).catch((err) => setError(mensajeErrorHttp(err)));
  }, [setError]);

  function conmutar(permiso) {
    const { rol, codigo_accion, permitido } = permiso;
    accion.ejecutar(async () => {
      await cambiarPermiso({ rol, codigo_accion, permitido: !permitido });
      setMatriz((m) => ({
        ...m,
        permisos: m.permisos.map((p) => (p.rol === rol && p.codigo_accion === codigo_accion ? { ...p, permitido: !permitido } : p)),
      }));
    }, 'Permiso actualizado.');
  }

  const buscar = (rol, codigo) => matriz.permisos.find((p) => p.rol === rol && p.codigo_accion === codigo);

  return (
    <div className="card">
      <h3>Matriz de permisos por acción</h3>
      <p className="helper">Las casillas deshabilitadas son reglas fijas del sistema. Los cambios rigen de inmediato en el servidor; los menús principales siguen organizados por rol.</p>
      <Mensajes error={accion.error} ok={accion.ok} />
      {matriz && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Acción</th>{matriz.roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
            <tbody>
              {matriz.acciones.map((a) => (
                <tr key={a.codigo}>
                  <td>{a.etiqueta}<small>{a.codigo}</small></td>
                  {matriz.roles.map((r) => {
                    const p = buscar(r, a.codigo);
                    return (
                      <td key={r}>
                        <input type="checkbox" aria-label={`${a.etiqueta} · ${r}`} checked={!!p?.permitido}
                          disabled={!p || p.bloqueado || accion.ocupado} onChange={() => conmutar(p)} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
