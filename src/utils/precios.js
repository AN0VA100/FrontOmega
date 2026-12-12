// Réplica exacta (con enteros) del cálculo del backend, para la vista previa.
const centesimas = (valor, factor) => BigInt(Math.round(Number(valor || 0) * factor));

function dividir(numerador, divisor, mitadPar) {
  const cociente = numerador / divisor;
  const doble = (numerador % divisor) * 2n;
  const sube = doble > divisor || (doble === divisor && (!mitadPar || cociente % 2n === 1n));
  return Number(sube ? cociente + 1n : cociente);
}

/** Costo neto unitario con descuentos en cascada (porcentajes 0-100). */
export function costoNeto(costoBase, descuentos = []) {
  let numerador = BigInt(Number(costoBase) || 0);
  let divisor = 1n;
  for (const d of descuentos) {
    numerador *= 10000n - centesimas(d, 100);
    divisor *= 10000n;
  }
  return dividir(numerador, divisor, true);
}

/** Precio de lista CLP = costo neto x (1 + margen/100), redondeo comercial. */
export const precioConMargen = (neto, margen) =>
  dividir(BigInt(neto) * (10000n + centesimas(margen, 100)), 10000n, false);
