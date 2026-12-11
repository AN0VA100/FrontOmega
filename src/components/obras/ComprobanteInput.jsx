import React, { useState } from 'react';
import { esRutaSegura } from '../../utils/sanitize';
import { subirComprobanteArchivo } from '../../services/comprobantesObraApi';
import { mensajeErrorHttp } from '../../utils/httpErrors';

export default function ComprobanteInput({ value = '', onChange, disabled = false }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');

  async function elegirArchivo(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setError('');
    setSubiendo(true);
    try {
      const url = await subirComprobanteArchivo(archivo);
      if (!url || !esRutaSegura(url)) throw new Error('El servidor devolvió una URL no válida.');
      onChange?.(url);
    } catch (err) {
      setError(err?.response ? mensajeErrorHttp(err, 'No se pudo subir el comprobante.') : (err.message || 'No se pudo subir el comprobante.'));
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="comp-input">
      <label>
        Subir comprobante (JPG, PNG, WebP o PDF, máx. 5 MB)
        <input
          type="file"
          accept="image/*,.pdf"
          onChange={elegirArchivo}
          disabled={disabled || subiendo}
        />
      </label>
      {subiendo && <small role="status">Subiendo comprobante…</small>}
      {error && <small role="alert" style={{ color: '#b42318' }}>{error}</small>}
      <label>
        Enlace o ruta de comprobante (opcional)
        <input
          type="text"
          maxLength={500}
          placeholder="Se completa solo al subir un archivo, o pega un enlace"
          value={value}
          onChange={(e) => {
            const valor = e.target.value.replace(/[\u0000-\u001F\u007F]/g, '');
            if (esRutaSegura(valor)) onChange?.(valor);
          }}
          disabled={disabled || subiendo}
        />
      </label>
    </div>
  );
}
