import React from 'react';

export default function ComprobanteInput({ value = '', onChange, disabled = false }) {
  return (
    <div className="comp-input">
      <label>
        Enlace o ruta de comprobante (opcional)
        <input
          type="text"
          maxLength={500}
          placeholder="Ej.: https://drive.google.com/... o carpeta/boleta-123.jpg"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          disabled={disabled}
        />
      </label>
      <small>Puedes pegar un enlace al respaldo digital o el identificador interno del documento.</small>
    </div>
  );
}