import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InventoryReal from '../src/InventoryReal';
import PurchasesReal from '../src/PurchasesReal';
import Users from '../src/Users';
import MobileLayout from '../src/components/tecnico/MobileLayout';
import { egresosPendientes } from '../src/components/inventario/egresos';
import { coincideCuenta } from '../src/components/finanzas/FiltrosCuenta';
import { db } from '../src/offline/db';
import { procesarColaSincronizacion } from '../src/offline/syncEngine';
import { validarOperacionOffline, PREFIJO_FIRMA } from '../src/utils/sanitize';
import { costoNeto, precioConMargen } from '../src/utils/precios';
import { archivo, backend, enLinea, PNG, sesion, simularCanvas } from './helpers';

vi.mock('react-signature-canvas', () => ({ default: React.forwardRef(() => <div />) }));

const articulos = [
  { id: 9, codigo_interno: 'GAS', nombre: 'Gas', unidad_medida: 'Kg', stock_disponible: '5.00', margen_porcentaje: '40.00', precio_lista_vigente: 100 },
  { id: 10, codigo_interno: 'FIL', nombre: 'Filtro', unidad_medida: 'Un', stock_disponible: '8.00' },
];
const egreso = { id: 31, id_articulo: 9, id_obra: 4, tipo_movimiento: 'Egreso', cantidad: '3.00', articulo_nombre: 'Gas' };
const merma = (id, autor) => ({ id, articulo_nombre: 'Gas', cantidad: '1.00', motivo: 'Fuga detectada', solicitado_por: autor, ruta_fotografia: 'https://x.cl/a.jpg' });
const base = {
  'get logistica/articulos/': [200, articulos], 'get logistica/cardex/': [200, [egreso]],
  'get obras/lookups/mis-obras/': [200, [{ id: 4, label: 'Obra #4' }]],
};

async function inventario(user, pestana, rutas = {}, rol = 'Bodega/Logística') {
  sesion(rol);
  const api = backend({ ...base, ...rutas });
  render(<InventoryReal role={rol} />);
  await screen.findByText('Artículos registrados: 2');
  await user.click(screen.getByRole('tab', { name: pestana }));
  return api;
}
const elegir = (user, etiqueta, valor) => user.selectOptions(screen.getByLabelText(etiqueta), valor);

describe('Inventario avanzado', () => {
  // A04 | Doble control de mermas | La propia queda bloqueada y la ajena se autoriza | Nadie se autoriza a sí mismo
  it('bloquea autorizar la merma propia y autoriza la de otro', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Mermas', {
      'get logistica/mermas/': [200, [merma(1, 7), merma(2, 99)]], 'post logistica/mermas/2/resolver/': [200, {}],
    }, 'Supervisor de Obras');
    const [propia, ajena] = await screen.findAllByRole('button', { name: 'Autorizar Merma' });
    expect(propia).toBeDisabled();
    expect(screen.getByRole('note')).toHaveTextContent('otra persona');
    expect(screen.queryByRole('button', { name: 'Registrar merma' })).toBeNull();
    await user.click(ajena);
    await waitFor(() => expect(api.de('post', 'logistica/mermas/2/resolver/')[0].cuerpo).toEqual({ estado: 'APROBADA' }));
  });

  it('registra una merma con foto y exige la fotografía', async () => {
    simularCanvas();
    const user = userEvent.setup();
    const api = await inventario(user, 'Mermas', {
      'get logistica/mermas/': [200, []], 'post logistica/mermas/evidencia/': [201, { url: 'https://x.cl/f.jpg' }], 'post logistica/mermas/': [201, {}],
    });
    await elegir(user, 'Artículo', '9');
    await user.type(screen.getByLabelText('Cantidad'), '1');
    await user.type(screen.getByLabelText('Motivo'), 'Envase roto');
    await user.click(screen.getByRole('button', { name: 'Registrar merma' }));
    expect(screen.getByRole('alert')).toHaveTextContent('fotografía');
    await user.upload(screen.getByLabelText(/Fotografía/), archivo('a.png', 'image/png', PNG));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    await user.click(screen.getByRole('button', { name: 'Registrar merma' }));
    expect(await screen.findByText(/cuando otra persona/)).toBeInTheDocument();
    expect(api.de('post', 'logistica/mermas/')[0].cuerpo).toMatchObject({ id_articulo: 9, cantidad: '1.00', ruta_fotografia: 'https://x.cl/f.jpg' });
    expect(api.de('post', 'logistica/mermas/')[0].cuerpo.client_uuid).toBeTruthy();
  });

  it('calcula el saldo devolvible', () => {
    const movs = [egreso,
      { id: 32, tipo_movimiento: 'Devolucion', id_movimiento_original: 31, cantidad: '2.00' },
      { id: 33, tipo_movimiento: 'Reversa', id_movimiento_original: 32, cantidad: '0.50' }];
    expect(egresosPendientes(movs)[0].pendiente).toBe(1.5);
  });

  it('devuelve contra un egreso sin superar lo pendiente', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Devoluciones', { 'post logistica/cardex/': [201, {}] });
    await elegir(user, 'Egreso de origen', '31');
    await user.type(screen.getByLabelText('Cantidad a devolver'), '4');
    await user.type(screen.getByLabelText('Motivo'), 'Sobrante de obra');
    await user.click(screen.getByRole('button', { name: 'Registrar devolución' }));
    expect(screen.getByRole('alert')).toHaveTextContent('no superar 3');
    await user.clear(screen.getByLabelText('Cantidad a devolver'));
    await user.type(screen.getByLabelText('Cantidad a devolver'), '2');
    await user.click(screen.getByRole('button', { name: 'Registrar devolución' }));
    await screen.findByText(/Devolución registrada/);
    expect(api.de('post', 'logistica/cardex/')[0].cuerpo).toMatchObject({
      tipo_movimiento: 'Devolucion', id_movimiento_original: 31, id_articulo: 9, cantidad: '2.00', motivo: 'Sobrante de obra',
    });
  });

  it('registra un cambio de material en una sola petición', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Cambios', { 'post logistica/cambios/': [201, {}] });
    await elegir(user, 'Egreso de origen', '31');
    await user.type(screen.getByLabelText('Cantidad devuelta'), '1');
    await elegir(user, 'Artículo entregado', '10');
    await user.type(screen.getByLabelText('Cantidad entregada'), '2');
    await user.type(screen.getByLabelText('Motivo'), 'Repuesto defectuoso');
    await user.click(screen.getByRole('button', { name: 'Registrar cambio' }));
    await screen.findByText(/Cambio registrado/);
    expect(api.de('post', 'logistica/cambios/')[0].cuerpo).toMatchObject({
      id_movimiento_original: 31, id_articulo_nuevo: 10, cantidad: '1.00', cantidad_nueva: '2.00',
    });
  });

  it('registra uso interno sin obra', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Uso interno', { 'post logistica/cardex/': [201, {}] });
    await elegir(user, 'Artículo', '9');
    await user.type(screen.getByLabelText('Cantidad'), '1');
    await user.click(screen.getByRole('button', { name: 'Registrar salida' }));
    expect(screen.getByRole('alert')).toHaveTextContent('obligatorios');
    await user.type(screen.getByLabelText('Área'), 'Taller');
    await user.type(screen.getByLabelText('Responsable'), 'Ana');
    await user.type(screen.getByLabelText('Motivo'), 'Prueba de equipo');
    await user.click(screen.getByRole('button', { name: 'Registrar salida' }));
    await screen.findByText(/uso interno registrada/);
    const cuerpo = api.de('post', 'logistica/cardex/')[0].cuerpo;
    expect(cuerpo).toMatchObject({ tipo_movimiento: 'UsoInterno', area: 'Taller', responsable: 'Ana' });
    expect(cuerpo).not.toHaveProperty('id_obra');
  });

  it('muestra la diferencia del conteo y la registra', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Conteo físico', { 'get logistica/conteos/': [200, []], 'post logistica/conteos/': [200, {}] });
    await user.type(screen.getByLabelText('Conteo real de Gas'), '4.5');
    expect(screen.getByText('-0.50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Registrar conteo' })[0]);
    await waitFor(() => expect(api.de('post', 'logistica/conteos/')[0].cuerpo).toEqual({ id_articulo: 9, stock_fisico: '4.50' }));
  });

  it('busca artículos y muestra los últimos precios', async () => {
    const user = userEvent.setup();
    const api = await inventario(user, 'Búsqueda y precios', {
      'get logistica/articulos/9/': [200, { ultimos_precios: [{ fecha: '2026-01-02', costo_neto: 1500 }] }],
    });
    await user.type(screen.getByLabelText('Buscar artículo'), 'gas');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await user.click((await screen.findAllByRole('button', { name: 'Últimos 3 precios' }))[0]);
    expect(await screen.findByText('2026-01-02:', { exact: false })).toHaveTextContent('1.500');
    expect(api.de('get', 'logistica/articulos/').at(-1).config.params).toEqual({ search: 'gas' });
    expect(screen.queryByRole('button', { name: 'Guardar margen' })).toBeNull();
  });
});

describe('Margen en compras', () => {
  const rutas = { ...base, 'get compras/proveedores/': [200, [{ id: 1, razon_social: 'Frío Sur', rut: '76222222-2' }]], 'get compras/documentos/': [200, []] };

  it('calcula igual que el backend', () => {
    expect(precioConMargen(1005, '30')).toBe(1307);
    expect(precioConMargen(1005, '50')).toBe(1508);
    expect(costoNeto('1005', ['50', '0', '0'])).toBe(502);
  });

  const abrir = async (user, rol) => {
    sesion(rol);
    backend(rutas);
    render(<PurchasesReal />);
    await user.click(await screen.findByRole('button', { name: /Registrar documento/ }));
    await user.selectOptions(await screen.findByLabelText(/Artículo de inventario/), '9');
  };

  it('muestra la vista previa con el margen del artículo', async () => {
    const user = userEvent.setup();
    await abrir(user, 'Administración');
    await user.click(screen.getByLabelText(/Actualizar precio de lista/));
    expect(screen.getByLabelText('Margen %')).toHaveValue(40);
    expect(screen.getByText(/Nuevo precio de lista/)).toHaveTextContent('1.400');
  });

  it('oculta la opción a Bodega', async () => {
    await abrir(userEvent.setup(), 'Bodega/Logística');
    expect(screen.queryByLabelText(/Actualizar precio de lista/)).toBeNull();
  });
});

describe('Administración', () => {
  const props = { auth: { nombre_rol: 'Administrador General' }, users: [], roles: [], refreshUsers: () => {}, toast: () => {} };

  it('filtra la bitácora y muestra valores legibles', async () => {
    sesion('Administrador General');
    const api = backend({ 'get core/auditoria/': [200, { count: 1, results: [{ id_log: 1, fecha_hora: '2026-01-01T10:00:00Z', usuario_username: 'ana', tipo_operacion: 'UPDATE', tabla_afectada: 'x', valor_anterior: { monto: 1 }, valor_nuevo: { monto: 2 } }] }] });
    const user = userEvent.setup();
    render(<Users {...props} />);
    await user.click(screen.getByRole('tab', { name: 'Bitácora de auditoría' }));
    expect(await screen.findByText('ana')).toBeInTheDocument();
    expect(screen.getAllByText('monto:')).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText('Tipo de operación'), 'UPDATE');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() => expect(api.de('get', 'core/auditoria/').at(-1).config.params).toMatchObject({ operacion: 'UPDATE', offset: 0 }));
  });

  it('conmuta permisos y respeta las casillas fijas', async () => {
    sesion('Administrador General');
    const api = backend({
      'get core/permisos-rol/': [200, { roles: ['Bodega/Logística', 'Técnico'], acciones: [{ codigo: 'cardex.ver', etiqueta: 'Ver Cardex' }], permisos: [
        { rol: 'Bodega/Logística', codigo_accion: 'cardex.ver', permitido: true, bloqueado: false },
        { rol: 'Técnico', codigo_accion: 'cardex.ver', permitido: false, bloqueado: true }] }],
      'patch core/permisos-rol/': [200, {}],
    });
    const user = userEvent.setup();
    render(<Users {...props} />);
    await user.click(screen.getByRole('tab', { name: 'Permisos por acción' }));
    expect(await screen.findByLabelText('Ver Cardex · Técnico')).toBeDisabled();
    const casilla = screen.getByLabelText('Ver Cardex · Bodega/Logística');
    await user.click(casilla);
    await screen.findByText('Permiso actualizado.');
    expect(casilla).not.toBeChecked();
    expect(api.de('patch', 'core/permisos-rol/')[0].cuerpo).toEqual({ rol: 'Bodega/Logística', codigo_accion: 'cardex.ver', permitido: false });
  });

  it('no ofrece permisos a Administración', () => {
    sesion('Administración');
    backend({});
    render(<Users {...props} auth={{ nombre_rol: 'Administración' }} />);
    expect(screen.queryByRole('tab', { name: 'Permisos por acción' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Bitácora de auditoría' })).toBeInTheDocument();
  });
});

describe('Checklist, solicitud de presupuesto y filtros', () => {
  beforeEach(() => Promise.all([db.syncQueue.clear(), db.obrasCache.clear(), db.articulosCache.clear()]));

  it('conserva el checklist saneado en la cola offline', () => {
    const limpio = validarOperacionOffline('HOJA_SERVICIO', {
      id_obra: 4, firma_canvas_base64: `${PREFIJO_FIRMA}AAAA`, observaciones: ' Listo ',
      checklist: [{ tarea: ' Sellos ', realizado: true, extra: 1 }, { tarea: '  ', realizado: false }],
    });
    expect(limpio.checklist).toEqual([{ tarea: 'Sellos', realizado: true }]);
    expect(limpio.observaciones).toBe('Listo');
  });

  it('encola la solicitud de presupuesto sin red y la envía al volver', async () => {
    sesion('Técnico');
    const api = backend({
      'get obras/lookups/mis-obras/': [200, [{ id: 4, label: 'Obra #4', cliente: 'Frutícola' }]],
      'get logistica/lookups/articulos-activos/': [200, []], 'post obras/4/solicitudes-presupuesto/': [201, {}],
    });
    enLinea(false);
    const user = userEvent.setup();
    const { container } = render(<MobileLayout back={() => {}} />);
    const boton = await screen.findByRole('button', { name: /Solicitar Presupuesto/ });
    await waitFor(() => expect(boton).toBeEnabled());
    await user.click(boton);
    await user.type(screen.getByLabelText(/Trabajo adicional/), 'corto');
    await user.click(screen.getByRole('button', { name: /solicitud/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('15 caracteres');
    await user.type(screen.getByLabelText(/Trabajo adicional/), ' cambiar compresor dañado');
    await user.click(screen.getByRole('button', { name: /solicitud/i }));
    expect(await screen.findByText(/quedó guardada/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\$\s?\d/);
    enLinea(true);
    await procesarColaSincronizacion();
    expect(api.de('post', 'obras/4/solicitudes-presupuesto/')[0].cuerpo).toMatchObject({ descripcion: 'corto cambiar compresor dañado' });
    expect(api.de('post', 'obras/4/solicitudes-presupuesto/')[0].cuerpo.client_uuid).toBeTruthy();
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('filtra cuentas por estado y vencimiento', () => {
    const cuenta = { estado: 'PENDIENTE', saldo: 10, vencida: true, vence: '2020-01-01' };
    expect(coincideCuenta(cuenta, 'PENDIENTE', 'vencidas')).toBe(true);
    expect(coincideCuenta(cuenta, 'PAGADA', '')).toBe(false);
    expect(coincideCuenta(cuenta, '', 'aldia')).toBe(false);
  });
});
