import React, { useState } from 'react';
import { limpiarTexto } from '../../utils/sanitize';

export const TAREAS_BASE = [
  'Revisión de temperatura de la cámara',
  'Verificación de presiones de refrigerante',
  'Inspección de evaporador y condensador',
  'Revisión de tablero y conexiones eléctricas',
  'Sello de puertas y drenajes',
];
export const checklistInicial = () => TAREAS_BASE.map((tarea) => ({ tarea, realizado: false }));

/** Lista de inspección editable: marcar, quitar y agregar tareas (máx. 50). */
export default function ChecklistInspeccion({ items, onChange, movil = false, disabled = false }) {
  const [nueva, setNueva] = useState('');
  const fila = movil ? { display: 'flex', gap: 12, alignItems: 'center', minHeight: 54 } : { display: 'flex', gap: 8, alignItems: 'center' };

  function agregar() {
    const tarea = limpiarTexto(nueva, 200);
    if (!tarea || items.length >= 50) return;
    onChange([...items, { tarea, realizado: false }]);
    setNueva('');
  }

  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0 }}>
      <legend className={movil ? 'mob-label' : ''}>Checklist de inspección ({items.filter((i) => i.realizado).length}/{items.length})</legend>
      {items.map((item, indice) => (
        <div key={indice} style={fila}>
          <label style={{ ...fila, flex: 1 }}>
            <input type="checkbox" style={movil ? { width: 28, height: 28 } : undefined} checked={item.realizado}
              onChange={(e) => onChange(items.map((x, i) => (i === indice ? { ...x, realizado: e.target.checked } : x)))} />
            <span>{item.tarea}</span>
          </label>
          <button type="button" className={movil ? 'mob-btn-secondary' : 'btn tiny ghost'} aria-label={`Quitar ${item.tarea}`}
            onClick={() => onChange(items.filter((_, i) => i !== indice))}>×</button>
        </div>
      ))}
      <div style={fila}>
        <input className={movil ? 'mob-input' : 'form-control'} aria-label="Nueva tarea de inspección" maxLength={200}
          value={nueva} onChange={(e) => setNueva(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } }} />
        <button type="button" className={movil ? 'mob-btn-secondary' : 'btn tiny subtle'} onClick={agregar}>Agregar tarea</button>
      </div>
    </fieldset>
  );
}
