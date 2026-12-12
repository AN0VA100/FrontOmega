import React, { useState } from 'react';
import { egresosPendientes } from './egresos';

export default function SelectorEgreso({ movimientos, articulos, value, onChange }) {
  const [obra, setObra] = useState('');
  const [articulo, setArticulo] = useState('');
  const egresos = egresosPendientes(movimientos);
  const obras = [...new Set(egresos.map((e) => e.id_obra).filter(Boolean))];
  const visibles = egresos.filter(
    (e) => (!obra || String(e.id_obra) === obra) && (!articulo || String(e.id_articulo) === articulo),
  );
  const nombre = (e) => e.articulo_nombre || articulos.find((a) => a.id === e.id_articulo)?.nombre || `#${e.id_articulo}`;

  return (
    <>
      <div className="form-field">
        <label htmlFor="egreso-obra">Filtrar por obra</label>
        <select id="egreso-obra" className="form-control" value={obra} onChange={(e) => { setObra(e.target.value); onChange(null); }}>
          <option value="">Todas</option>
          {obras.map((id) => <option key={id} value={id}>Obra #{id}</option>)}
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="egreso-articulo">Filtrar por artículo</label>
        <select id="egreso-articulo" className="form-control" value={articulo} onChange={(e) => { setArticulo(e.target.value); onChange(null); }}>
          <option value="">Todos</option>
          {articulos.map((a) => <option key={a.id} value={a.id}>{a.codigo_interno} - {a.nombre}</option>)}
        </select>
      </div>
      <div className="form-field full">
        <label htmlFor="egreso-origen">Egreso de origen</label>
        <select id="egreso-origen" className="form-control" required value={value?.id || ''}
          onChange={(e) => onChange(egresos.find((x) => String(x.id) === e.target.value) || null)}>
          <option value="">Selecciona un egreso</option>
          {visibles.map((e) => (
            <option key={e.id} value={e.id}>
              #{e.id} · Obra #{e.id_obra} · {nombre(e)} · pendiente {e.pendiente}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
