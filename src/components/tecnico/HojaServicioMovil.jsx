import React, { useEffect, useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { TIPO_OPERACION } from '../../offline/db';
import { generarUUIDv4 } from '../../offline/syncEngine';

/**
 * Redimensiona y comprime la fotografía capturada por la cámara para que
 * ocupe poco espacio en IndexedDB offline y suba rápido en redes móviles.
 */
async function optimizarFotoCamara(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const urlTemporal = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const MAX_DIM = 1400;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(urlTemporal);
            if (!blob) {
              reject(new Error('No se pudo procesar la fotografía de la cámara.'));
              return;
            }
            resolve(blob);
          },
          'image/jpeg',
          0.82
        );
      } catch (err) {
        URL.revokeObjectURL(urlTemporal);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(urlTemporal);
      reject(new Error('Archivo de imagen no válido.'));
    };

    img.src = urlTemporal;
  });
}

export default function HojaServicioMovil({
  obra,
  isOnline,
  encolarOperacion,
  onVolver,
  onExito,
}) {
  const sigCanvasRef = useRef(null);
  const sigContainerRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [canvasWidth, setCanvasWidth] = useState(340);
  const [firmaBase64, setFirmaBase64] = useState('');
  const [fotoBlob, setFotoBlob] = useState(null);
  const [fotoPreviewUrl, setFotoPreviewUrl] = useState('');
  const [observacionTecnica, setObservacionTecnica] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const actualizarAncho = () => {
      if (sigContainerRef.current) {
        const ancho = Math.floor(sigContainerRef.current.clientWidth);
        if (ancho > 100) setCanvasWidth(ancho);
      }
    };
    actualizarAncho();
    window.addEventListener('resize', actualizarAncho);
    return () => window.removeEventListener('resize', actualizarAncho);
  }, []);

  useEffect(() => {
    return () => {
      if (fotoPreviewUrl) URL.revokeObjectURL(fotoPreviewUrl);
    };
  }, [fotoPreviewUrl]);

  async function handleCapturaCamara(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    if (!file.type.startsWith('image/')) {
      setError('El archivo capturado debe ser una fotografía.');
      return;
    }

    try {
      const blobComprimido = await optimizarFotoCamara(file);
      if (fotoPreviewUrl) URL.revokeObjectURL(fotoPreviewUrl);
      const preview = URL.createObjectURL(blobComprimido);
      setFotoBlob(blobComprimido);
      setFotoPreviewUrl(preview);
    } catch (err) {
      setError(err.message || 'Error al procesar la fotografía.');
    } finally {
      e.target.value = '';
    }
  }

  function handleFinTrazoFirma() {
    const pad = sigCanvasRef.current;
    if (!pad || pad.isEmpty()) {
      setFirmaBase64('');
      return;
    }
    setFirmaBase64(pad.toDataURL('image/png'));
  }

  function limpiarFirma() {
    sigCanvasRef.current?.clear();
    setFirmaBase64('');
  }

  async function handleGuardarHoja(e) {
    e.preventDefault();
    if (guardando) return;
    setError('');

    const pad = sigCanvasRef.current;
    const firmaFinal =
      firmaBase64 || (pad && !pad.isEmpty() ? pad.toDataURL('image/png') : '');

    if (!fotoBlob) {
      setError('Debes tomar al menos una fotografía de evidencia con la cámara.');
      return;
    }

    if (!firmaFinal) {
      setError('Falta la firma de conformidad del cliente en el recuadro.');
      return;
    }

    setGuardando(true);
    try {
      const clientUuid = generarUUIDv4();

      const payload = {
        client_uuid: clientUuid,
        id_obra: Number(obra.id),
        ruta_fotografia: null, // Se completa automáticamente al subir fotoBlob
        firma_canvas_base64: firmaFinal,
        estado_firma: true,
      };

      const resultado = await encolarOperacion({
        tipo: TIPO_OPERACION.HOJA_SERVICIO,
        obraId: obra.id,
        resumen: `Hoja de servicio · ${obra.label || `Obra #${obra.id}`}${
          observacionTecnica.trim() ? ` (${observacionTecnica.trim().slice(0, 40)})` : ''
        }`,
        payload,
        fotoBlob,
        fotoNombre: `hoja-obra-${obra.id}-${clientUuid.slice(0, 8)}.jpg`,
      });

      onExito(
        resultado.sincronizado
          ? `Hoja de servicio enviada y firmada (UUID: ${clientUuid.slice(0, 8)}).`
          : `Sin conexión: Hoja guardada en cola offline (UUID: ${clientUuid.slice(0, 8)}). Se enviará al recuperar señal.`
      );
    } catch (err) {
      setError(err.message || 'No fue posible guardar la hoja de servicio.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mob-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span className="mob-kicker">CIERRE EN TERRENO</span>
        <button type="button" className="mob-btn-secondary" onClick={onVolver}>
          ← Volver
        </button>
      </div>

      <h2 className="mob-title">Cerrar Hoja de Servicio</h2>
      <p className="mob-subtitle" style={{ marginBottom: 18 }}>
        <strong>{obra.label}</strong>
      </p>

      {error && (
        <div className="mob-alert error" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleGuardarHoja}>
        {/* 1. Captura fotográfica directa con cámara trasera */}
        <div className="mob-field">
          <label className="mob-label">1. Evidencia fotográfica del equipo / trabajo *</label>
          <div className="mob-camera-box">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleCapturaCamara}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="mob-camera-trigger"
              onClick={() => cameraInputRef.current?.click()}
            >
              📷 {fotoBlob ? 'Volver a tomar fotografía' : 'Abrir cámara y tomar foto'}
            </button>

            {fotoPreviewUrl && (
              <div className="mob-photo-preview">
                <img src={fotoPreviewUrl} alt="Evidencia capturada del servicio" />
              </div>
            )}
          </div>
        </div>

        {/* 2. Observación opcional de referencia local */}
        <div className="mob-field">
          <label className="mob-label" htmlFor="mob-obs-hoja">
            2. Resumen breve de trabajos (opcional)
          </label>
          <textarea
            id="mob-obs-hoja"
            className="mob-textarea"
            value={observacionTecnica}
            onChange={(e) => setObservacionTecnica(e.target.value)}
            placeholder="Ej.: Cambio de válvula de expansión y carga de refrigerante R404A."
          />
        </div>

        {/* 3. Firma táctil del cliente con react-signature-canvas */}
        <div className="mob-field">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <label className="mob-label" style={{ margin: 0 }}>
              3. Firma de conformidad del cliente *
            </label>
            <button type="button" className="mob-btn-secondary" onClick={limpiarFirma}>
              Limpiar firma
            </button>
          </div>

          <div className="mob-sig-wrapper" ref={sigContainerRef}>
            <SignatureCanvas
              ref={sigCanvasRef}
              penColor="#091e36"
              minWidth={2.2}
              maxWidth={4.2}
              backgroundColor="#ffffff"
              onEnd={handleFinTrazoFirma}
              canvasProps={{
                width: canvasWidth,
                height: 210,
                className: 'mob-sig-canvas',
                'aria-label': 'Recuadro táctil para firma del cliente',
              }}
            />
          </div>
          <small style={{ display: 'block', marginTop: 6, color: '#334e6a', fontWeight: 700 }}>
            {firmaBase64 ? '✓ Firma capturada correctamente' : 'Solicite al cliente firmar con el dedo dentro del recuadro.'}
          </small>
        </div>

        <button type="submit" className="mob-btn-submit verde" disabled={guardando}>
          {guardando
            ? 'Procesando cierre…'
            : isOnline
            ? '✓ Firmar y Enviar Hoja de Servicio'
            : '💾 Guardar Hoja Offline (Se enviará al reconectar)'}
        </button>
      </form>
    </div>
  );
}