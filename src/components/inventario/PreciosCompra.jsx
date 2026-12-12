import React, { useEffect, useState } from 'react';
import { money } from '../../data';
import { getArticulo } from '../../services/inventarioAvanzadoApi';
import { mensajeErrorHttp } from '../../utils/httpErrors';

/** Botón con panel de los tres últimos precios de compra de un artículo. */
export default function PreciosCompra({ articuloId }) {
  const [precios, setPrecios] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setAbierto(false); setPrecios(null); setError(''); }, [articuloId]);

  async function alternar() {
    if (abierto) return setAbierto(false);
    setAbierto(true);
    setError('');
    try {
      setPrecios((await getArticulo(articuloId)).ultimos_precios || []);
    } catch (err) {
      setError(mensajeErrorHttp(err));
    }
  }

  return (
    <div>
      <button type="button" className="btn tiny ghost" disabled={!articuloId} aria-expanded={abierto} onClick={alternar}>
        Últimos 3 precios
      </button>
      {abierto && (
        <div className="card" style={{ marginTop: 6 }} role="region" aria-label="Últimos precios de compra">
          {error && <p role="alert">{error}</p>}
          {!error && precios === null && <p className="helper">Consultando…</p>}
          {precios?.length === 0 && <p className="helper">Sin compras registradas.</p>}
          {precios?.length > 0 && (
            <ul>
              {precios.map((p, i) => <li key={i}>{p.fecha}: <strong>{money(p.costo_neto)}</strong></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
