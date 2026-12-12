import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import ClientesFinanzasReal from '../src/ClientesFinanzasReal';
import DashboardReal from '../src/DashboardReal';
import InventoryReal from '../src/InventoryReal';
import ObrasReal from '../src/ObrasReal';
import PurchasesReal from '../src/PurchasesReal';
import ReportesReal from '../src/ReportesReal';
import Users from '../src/Users';
import { useAuthStore } from '../src/stores/useAuthStore';
import { backend, sesion } from './helpers';

const listas = Object.fromEntries([
  'obras/solicitudes/', 'obras/obras/', 'obras/clientes/', 'obras/presupuestos/', 'obras/lookups/clientes/', 'core/lookups/tecnicos/',
  'logistica/articulos/', 'logistica/cardex/', 'reportes/alertas-stock/', 'reportes/rentabilidad-obras/', 'compras/proveedores/',
  'compras/documentos/', 'obras/horas-trabajadas/', 'obras/hojas-servicio/', 'core/usuarios/', 'core/roles/',
].map((u) => [`get ${u}`, [200, []]]));
const rutas = {
  ...listas,
  'get reportes/dashboard-kpis/': [200, { obras_por_estado: {}, alertas_stock_critico: 0, compras_del_mes: 0, presupuestos_aprobados_mes: 0 }],
  'get obras/alertas-financieras/': [200, {}],
};

function Ruta() {
  return <output data-testid="ruta">{useLocation().pathname}</output>;
}
const app = (ruta) => render(<MemoryRouter initialEntries={[ruta]}><App /><Ruta /></MemoryRouter>);
const enRuta = (esperada) => waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent(new RegExp(`^${esperada}$`)));

describe('App: autenticación y RBAC de rutas', () => {
  const login = async (user, clave = 'secreta') => {
    await user.type(screen.getByPlaceholderText('admin'), 'demo');
    await user.type(document.querySelector('input[type=password]'), clave);
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  };

  // A07 | Login y redirección según rol | Admin va al panel y Técnico a /tech; la sesión queda guardada | Credenciales malas muestran error y no guardan nada
  it('inicia sesión y redirige', async () => {
    let respuesta = [401, {}];
    backend({ ...rutas, 'get obras/lookups/mis-obras/': [200, []], 'get logistica/lookups/articulos-activos/': [200, []], 'post core/auth/login/': () => respuesta });
    const user = userEvent.setup();
    app('/login');
    await login(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.');
    expect(useAuthStore.getState().session).toBeNull();
    respuesta = [200, { access: 'a', refresh: 'r', nombre_rol: 'Técnico', id_usuario: 7 }];
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await enRuta('/tech');
    expect(useAuthStore.getState().session.nombre_rol).toBe('Técnico');
  });

  // A01 | Un rol no abre módulos ajenos escribiendo la URL | Los permitidos se muestran | Los prohibidos redirigen (Técnico a /tech, resto a /dashboard)
  it.each([
    ['Técnico', '/inventory', '/tech'], ['Técnico', '/security', '/tech'], ['Consulta', '/inventory', '/dashboard'],
    ['Consulta', '/solicitudes', '/dashboard'], ['Bodega/Logística', '/security', '/dashboard'],
    ['Supervisor de Obras', '/purchases', '/dashboard'], ['Administración', '/inventory', '/dashboard'],
    ['Administrador General', '/security', '/security'], ['Supervisor de Obras', '/solicitudes', '/solicitudes'],
  ])('%s en %s termina en %s', async (rol, ruta, destino) => {
    sesion(rol);
    backend({ ...rutas, 'get obras/lookups/mis-obras/': [200, []], 'get logistica/lookups/articulos-activos/': [200, []] });
    app(ruta);
    await enRuta(destino);
  });

  // A01 | Sesión sin rol (almacenamiento manipulado) | No aplica | No obtiene privilegios de Administrador: se trata como Consulta
  it('niega privilegios a una sesión sin rol', async () => {
    sesion(undefined);
    backend(rutas);
    app('/security');
    await enRuta('/dashboard');
  });

  // A07 | Sesión vencida e irrecuperable | No aplica | Si el refresh falla la app vuelve a la pantalla de login
  it('vuelve al login cuando vence la sesión', async () => {
    sesion('Administrador General');
    backend({});
    app('/dashboard');
    useAuthStore.getState().clearSession();
    expect(await screen.findByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});

describe('Páginas reales', () => {
  // A05 | Todas las páginas reales cargan y toleran errores | Renderizan con listas vacías | Con 500 en todas las consultas muestran el error sin romperse
  it.each([
    ['DashboardReal', () => <DashboardReal role="Administrador General" go={() => {}} />],
    ['InventoryReal', () => <InventoryReal role="Administrador General" />],
    ['PurchasesReal', () => <PurchasesReal />],
    ['ObrasReal', () => <ObrasReal />],
    ['ClientesFinanzasReal', () => <ClientesFinanzasReal />],
    ['ReportesReal', () => <ReportesReal />],
  ])('%s', async (_, pagina) => {
    sesion('Administrador General');
    const api = backend(rutas);
    const ok = render(<MemoryRouter>{pagina()}</MemoryRouter>);
    await waitFor(() => expect(api.llamadas.length).toBeGreaterThan(0));
    ok.unmount();
    backend(Object.fromEntries(Object.keys(rutas).map((k) => [k, [500, 'Traceback secreto']])));
    const { container } = render(<MemoryRouter>{pagina()}</MemoryRouter>);
    await waitFor(() => expect(container.textContent).toMatch(/error 500|problema|No se pudo|No fue posible/i));
    expect(container.textContent).not.toContain('Traceback secreto');
  });

  // A01 | Bodega no fija precio de lista | Administrador ve el campo precio y lo envía | Bodega no ve el campo y el payload no lo incluye
  it.each([['Administrador General', true], ['Bodega / Logística', false]])('precio de lista para %s', async (role, visible) => {
    const api = backend({ ...rutas, 'post logistica/articulos/': [201, {}] });
    const user = userEvent.setup();
    const { container } = render(<InventoryReal role={role} />);
    await user.click(await screen.findByRole('button', { name: /Nuevo|Agregar|artículo/i }));
    expect(Boolean(container.querySelector('[name=precio_lista_vigente]'))).toBe(visible);
    await user.type(container.querySelector('[name=codigo_interno]'), 'N-1');
    await user.type(container.querySelector('[name=nombre]'), 'Nuevo');
    await user.type(container.querySelector('[name=categoria]'), 'C');
    await user.type(container.querySelector('[name=unidad_medida]'), 'U');
    fireEvent.submit(container.querySelector('[name=codigo_interno]').closest('form'));
    await waitFor(() => expect(api.de('post', 'logistica/articulos/')).toHaveLength(1));
    expect('precio_lista_vigente' in api.de('post', 'logistica/articulos/')[0].cuerpo).toBe(visible);
  });

  // A01 | Gestión de usuarios | Administración crea un técnico con RUT normalizado | No ofrece el rol Administrador General y rechaza RUT inválido
  it('crea usuarios sin permitir escalar', async () => {
    const api = backend({ 'post core/usuarios/': [201, {}] });
    const user = userEvent.setup();
    const roles = [{ id_rol: 1, nombre_rol: 'Administrador General' }, { id_rol: 5, nombre_rol: 'Técnico' }];
    render(<Users auth={{ nombre_rol: 'Administración' }} users={[]} roles={roles} refreshUsers={vi.fn()} toast={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: '+ Crear usuario' }));
    expect(screen.queryByRole('option', { name: 'Administrador General' })).toBeNull();
    const campo = (n) => document.querySelector(`[name=${n}]`);
    await user.type(campo('username'), 'nuevo');
    await user.type(campo('rut'), '1-2<');
    await user.type(campo('password'), 'Clave-Segura-1');
    fireEvent.submit(campo('rut').closest('form'));
    expect(await screen.findByText(/RUT con formato/)).toBeInTheDocument();
    await user.clear(campo('rut'));
    await user.type(campo('rut'), '12.345.678-k');
    fireEvent.submit(campo('rut').closest('form'));
    await waitFor(() => expect(api.llamadas).toHaveLength(1));
    expect(api.llamadas[0].cuerpo).toMatchObject({ rut: '12345678-K', rol: 5 });
  });
});

describe('Sin sesión', () => {
  // A01 | Ninguna ruta interna es accesible sin autenticarse | Se muestra el login | Cada ruta redirige a /login sin llamar al backend
  it.each(['/dashboard', '/inventory', '/purchases', '/works', '/finance', '/reports', '/security', '/tech'])('%s redirige al login', async (ruta) => {
    useAuthStore.getState().clearSession();
    const api = backend({});
    app(ruta);
    await enRuta('/login');
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(api.llamadas).toHaveLength(0);
  });
});
