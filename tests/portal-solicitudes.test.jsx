import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import PortalPublico from '../src/PortalPublico';
import SolicitudesReal from '../src/SolicitudesReal';
import { backend, sesion } from './helpers';

const RUTA = 'post obras/solicitudes/publicas/';

async function llenar(user, cambios = {}) {
  const d = { nombre: 'Ana Pérez', correo: 'Ana@Correo.cl', telefono: '+56 9 1234 5678', comuna: 'Chillán', descripcion: 'La cámara no enfría desde ayer.', ...cambios };
  await user.type(screen.getByLabelText(/Nombre completo/), d.nombre);
  await user.type(screen.getByLabelText(/Correo electrónico/), d.correo);
  await user.type(screen.getByLabelText(/Teléfono/), d.telefono);
  await user.type(screen.getByLabelText(/Comuna o ciudad/), d.comuna);
  await user.selectOptions(screen.getByLabelText(/Tipo de atención/), 'Visita técnica');
  await user.type(screen.getByLabelText(/Qué necesitas/), d.descripcion);
  await user.click(screen.getByRole('checkbox'));
}
const enviar = () => fireEvent.submit(screen.getByRole('button', { name: /Enviar solicitud/ }).closest('form'));
const montar = () => render(<MemoryRouter initialEntries={['/solicitar']}><PortalPublico /></MemoryRouter>);

describe('PortalPublico', () => {
  // A03 | E2E del formulario público sin JWT | Payload saneado, correo en minúsculas, teléfono filtrado y folio mostrado | No se envía cabecera Authorization
  it('registra una solicitud saneada', async () => {
    const api = backend({ [RUTA]: [201, { id: 42 }] });
    const user = userEvent.setup();
    montar();
    await llenar(user);
    enviar();
    expect(await screen.findByText('#42')).toBeInTheDocument();
    const { cuerpo, config } = api.llamadas[0];
    expect(cuerpo).toMatchObject({ email: 'ana@correo.cl', telefono: '+56912345678', sitio_web: '', acepta_contacto: true });
    expect(config.headers.Authorization).toBeUndefined();
  });

  // A04 | Validación en cliente | Datos correctos se envían | Correo inválido, teléfono corto o descripción corta muestran alerta y no hay petición
  it.each([
    [{ correo: 'ana@correo' }, /correo electrónico válido/],
    [{ telefono: '12ab' }, /al menos 8/],
    [{ descripcion: 'corta' }, /15 caracteres/],
    [{ nombre: 'A' }, /Completa tu nombre/],
  ])('bloquea datos inválidos %o', async (cambios, mensaje) => {
    const api = backend({});
    const user = userEvent.setup();
    montar();
    await llenar(user, cambios);
    enviar();
    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
    expect(api.llamadas).toHaveLength(0);
  });

  // A05 | Errores 429, 400 y de red | Tras el error se puede reintentar | El botón nunca queda bloqueado
  it.each([[429, /Demasiadas/], [400, /antispam/], [0, /conexión/]])('maneja el error %s sin bloquear el botón', async (status, mensaje) => {
    backend({ [RUTA]: [status, { sitio_web: ['Solicitud rechazada por validación antispam.'] }] });
    const user = userEvent.setup();
    montar();
    await llenar(user);
    enviar();
    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
    expect(screen.getByRole('button', { name: /Enviar solicitud/ })).toBeEnabled();
  });
});

describe('SolicitudesReal', () => {
  const xss = '<script>window.__xss=1</script><img src=x onerror="window.__xss=1">';
  const item = { id: 3, nombre: xss, empresa: '', email: 'a@b.cl', telefono: '+569 1111', comuna: 'Chillán', tipo_servicio: 'Otro', descripcion: xss, estado: 'Nueva', nota_interna: '', fecha_creacion: '2026-01-01T10:00:00Z' };

  // A03 | Bandeja interna con XSS almacenado y seguimiento | El texto se muestra literal y PATCH envía solo estado y nota | No se crean nodos script ni img y nada se ejecuta
  it('neutraliza XSS y actualiza solo seguimiento', async () => {
    sesion('Administración');
    const api = backend({ 'get obras/solicitudes/': [200, [item]], 'patch obras/solicitudes/3/': [200, { ...item, estado: 'Contactada' }] });
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter><SolicitudesReal /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ver / Gestionar' }));
    expect(container.querySelector('script, img')).toBeNull();
    expect(screen.getAllByText(xss).length).toBeGreaterThan(0);
    expect(window.__xss).toBeUndefined();
    await user.selectOptions(screen.getByLabelText('Estado de la solicitud'), 'Contactada');
    await user.type(screen.getByLabelText(/Nota interna/), 'Llamada');
    fireEvent.submit(screen.getByLabelText(/Nota interna/).closest('form'));
    expect(await screen.findByText(/#3 actualizada/)).toBeInTheDocument();
    expect(api.de('patch', 'obras/solicitudes/3/')[0].cuerpo).toEqual({ estado: 'Contactada', nota_interna: 'Llamada' });
  });

  // A01 | Perfil sin permiso | La bandeja carga con 200 | Un 403 muestra el mensaje y no lista datos
  it('muestra el 403', async () => {
    backend({ 'get obras/solicitudes/': [403, {}] });
    render(<MemoryRouter><SolicitudesReal /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent(/perfil no tiene permiso/);
    expect(screen.queryByRole('button', { name: 'Ver / Gestionar' })).toBeNull();
  });
});
