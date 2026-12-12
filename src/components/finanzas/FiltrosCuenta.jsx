import React from 'react';
import { money } from '../../data';

const hoy = (dias = 0) => {
  const f = new Date();
  f.setDate(f.getDate() + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};

/** Filtro común de cuentas por cobrar y por pagar. */
export function coincideCuenta({ estado, saldo, vencida, vence }, filtroEstado, filtroVence) {
  if (filtroEstado && estado !== filtroEstado) return false;
  if (!filtroVence) return true;
  const debe = Number(saldo) > 0;
  if (filtroVence === 'vencidas') return debe && Boolean(vencida);
  if (filtroVence === 'proximas') return debe && !vencida && Boolean(vence) && vence >= hoy() && vence <= hoy(7);
  return debe && !vencida;
}

export default function FiltrosCuenta({ estado, onEstado, vence, onVence, saldo }) {
  return (
    <div className="toolbar">
      <label>
        Estado{' '}
        <select className="form-control" value={estado} onChange={(e) => onEstado(e.target.value)}>
          <option value="">Todos</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="ABONADA">Abonada</option>
          <option value="PAGADA">Pagada</option>
        </select>
      </label>
      <label>
        Vencimiento{' '}
        <select className="form-control" value={vence} onChange={(e) => onVence(e.target.value)}>
          <option value="">Todos</option>
          <option value="vencidas">Vencidas</option>
          <option value="proximas">Vencen en 7 días</option>
          <option value="aldia">Al día</option>
        </select>
      </label>
      <span role="status">Saldo pendiente filtrado: <strong>{money(saldo)}</strong></span>
    </div>
  );
}
