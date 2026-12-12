const c = (v) => Math.round(Number(v || 0) * 100);

/** Egresos con saldo devolvible: cantidad menos devoluciones y reversas vigentes. */
export function egresosPendientes(movimientos) {
  const referencias = new Map();
  for (const m of movimientos) {
    if (m.id_movimiento_original) {
      referencias.set(m.id_movimiento_original, [...(referencias.get(m.id_movimiento_original) || []), m]);
    }
  }
  const total = (id, tipo) => (referencias.get(id) || []).filter((m) => m.tipo_movimiento === tipo);
  const suma = (lista) => lista.reduce((s, m) => s + c(m.cantidad), 0);

  return movimientos
    .filter((m) => m.tipo_movimiento === 'Egreso')
    .map((e) => {
      const devoluciones = total(e.id, 'Devolucion');
      const devuelto = suma(devoluciones) - devoluciones.reduce((s, d) => s + suma(total(d.id, 'Reversa')), 0);
      return { ...e, pendiente: (c(e.cantidad) - suma(total(e.id, 'Reversa')) - devuelto) / 100 };
    })
    .filter((e) => e.pendiente > 0);
}
