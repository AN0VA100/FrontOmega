import React, { useCallback, useEffect, useState } from 'react';
import { useAccion } from '../../hooks/useAccion';
import { crearMerma, getMermas, resolverMerma, subirEvidenciaMerma } from '../../services/inventarioAvanzadoApi';
import { getMisObrasActivasLookup } from '../../services/obrasApi';
import { useAuthStore } from '../../stores/useAuthStore';
import { mensajeErrorHttp } from '../../utils/httpErrors';
import { limpiarTexto, MAX_EVIDENCIA, parseDecimal, prepararArchivoParaSubir, propsDecimal } from '../../utils/sanitize';
import Mensajes from '../Mensajes';

const lista = (d) => (Array.isArray(d) ? d : d?.results || []);
const VACIO = { articulo: '', obra: '', cantidad: '', motivo: '' };

export default function MermasPanel({ articulos, puedeRegistrar, puedeResolver, onCambio }) {
  const usuarioId = useAuthStore((s) => s.session?.id_usuario);
  const [datos, setDatos] = useState(VACIO);
  const [foto, setFoto] = useState(null);
  const [urlFoto, setUrlFoto] = useState('');
  const [version, setVersion] = useState(0);
  const [obras, setObras] = useState([]);
  const [pendientes, setPendientes] = useState(null);
  const [errorBandeja, setErrorBandeja] = useState('');
  const registro = useAccion();
  const resolucion = useAccion();
  const fijar = (campo) => (valor) => { setDatos((d) => ({ ...d, [campo]: valor })); registro.reiniciarUuid(); };

  const cargar = useCallback(async () => {
    setErrorBandeja('');
    try {
      setPendientes(lista(await getMermas('PENDIENTE')));
    } catch (err) {
      setErrorBandeja(mensajeErrorHttp(err));
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (puedeRegistrar) getMisObrasActivasLookup().then((d) => setObras(lista(d))).catch(() => {});
  }, [puedeRegistrar]);

  async function elegirFoto(event) {
    const file = event.target.files?.[0];
    setFoto(null); setUrlFoto(''); registro.reiniciarUuid(); registro.setError('');
    if (!file) return;
    try {
      setFoto(await prepararArchivoParaSubir(file, { maxBytes: MAX_EVIDENCIA }));
    } catch (err) {
      registro.setError(err.message);
    }
  }

  function registrar(event) {
    event.preventDefault();
    const articulo = articulos.find((a) => String(a.id) === datos.articulo);
    const cantidad = parseDecimal(datos.cantidad);
    const motivo = limpiarTexto(datos.motivo, 500);
    if (!articulo || cantidad === null) return registro.setError('Selecciona un artículo y una cantidad mayor a 0.');
    if (cantidad > Number(articulo.stock_disponible)) return registro.setError(`Stock insuficiente. Disponible: ${articulo.stock_disponible}.`);
    if (motivo.length < 5) return registro.setError('Indica un motivo de al menos 5 caracteres.');
    if (!foto) return registro.setError('Adjunta una fotografía de la merma.');
    registro.ejecutar(async () => {
      // La URL se conserva para no volver a subir la foto en un reintento.
      const url = urlFoto || (await subirEvidenciaMerma(foto.blob, foto.nombre)).url;
      setUrlFoto(url);
      await crearMerma({
        client_uuid: registro.uuid(), id_articulo: articulo.id, id_obra: datos.obra ? Number(datos.obra) : null,
        cantidad: cantidad.toFixed(2), motivo, ruta_fotografia: url,
      });
      setDatos(VACIO); setFoto(null); setUrlFoto(''); setVersion((v) => v + 1);
      await cargar();
    }, 'Merma registrada. El stock se descontará cuando otra persona la autorice.');
  }

  function resolver(merma, estado) {
    resolucion.ejecutar(async () => {
      await resolverMerma(merma.id, { estado });
      await Promise.all([cargar(), onCambio()]);
    }, estado === 'APROBADA' ? 'Merma autorizada y stock descontado.' : 'Merma rechazada.');
  }

  return (
    <>
      {puedeRegistrar && (
        <div className="card">
          <h3>Registrar merma</h3>
          <form onSubmit={registrar} key={version}>
            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="merma-articulo">Artículo</label>
                <select id="merma-articulo" className="form-control" value={datos.articulo} onChange={(e) => fijar('articulo')(e.target.value)}>
                  <option value="">Selecciona un artículo</option>
                  {articulos.map((a) => <option key={a.id} value={a.id}>{a.codigo_interno} - {a.nombre} ({a.stock_disponible})</option>)}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="merma-obra">Obra (opcional)</label>
                <select id="merma-obra" className="form-control" value={datos.obra} onChange={(e) => fijar('obra')(e.target.value)}>
                  <option value="">Sin obra</option>
                  {obras.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="merma-cantidad">Cantidad</label>
                <input {...propsDecimal({ onValor: fijar('cantidad') })} id="merma-cantidad" className="form-control" value={datos.cantidad} />
              </div>
              <div className="form-field">
                <label htmlFor="merma-foto">Fotografía (máx. 8 MB)</label>
                <input id="merma-foto" className="form-control" type="file" accept="image/jpeg,image/png,image/webp" onChange={elegirFoto} />
              </div>
              <div className="form-field full">
                <label htmlFor="merma-motivo">Motivo</label>
                <input id="merma-motivo" className="form-control" maxLength={500} value={datos.motivo} onChange={(e) => fijar('motivo')(e.target.value)} />
              </div>
            </div>
            <Mensajes error={registro.error} ok={registro.ok} />
            <button className="btn primary" disabled={registro.ocupado}>{registro.ocupado ? 'Enviando…' : 'Registrar merma'}</button>
          </form>
        </div>
      )}
      <div className="card">
        <h3>Mermas pendientes de autorización</h3>
        <p className="helper">Doble control: quien registra una merma no puede autorizarla.</p>
        {!puedeResolver && <p className="helper">Solo un perfil autorizado puede resolver estas solicitudes.</p>}
        <Mensajes error={errorBandeja || resolucion.error} ok={resolucion.ok} />
        {pendientes?.length === 0 && <p>No hay mermas pendientes.</p>}
        {pendientes?.length > 0 && (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Artículo</th><th>Cantidad</th><th>Motivo</th><th>Registró</th><th>Foto</th><th>Acciones</th></tr></thead>
              <tbody>
                {pendientes.map((m) => {
                  const propia = Number(m.solicitado_por) === Number(usuarioId);
                  return (
                    <tr key={m.id}>
                      <td>{m.articulo_nombre}</td>
                      <td>{m.cantidad}</td>
                      <td>{m.motivo}</td>
                      <td>{m.solicitado_por_username || `#${m.solicitado_por}`}</td>
                      <td>
                        {/^https?:\/\//i.test(m.ruta_fotografia || '') && (
                          <a href={m.ruta_fotografia} target="_blank" rel="noreferrer">Ver foto</a>
                        )}
                      </td>
                      <td>
                        {puedeResolver && (
                          <>
                            <button type="button" className="btn tiny primary" disabled={propia || resolucion.ocupado}
                              onClick={() => resolver(m, 'APROBADA')}>Autorizar Merma</button>{' '}
                            <button type="button" className="btn tiny danger" disabled={propia || resolucion.ocupado}
                              onClick={() => resolver(m, 'RECHAZADA')}>Rechazar</button>
                            {propia && <small role="note">Tú la registraste: debe autorizarla otra persona.</small>}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
