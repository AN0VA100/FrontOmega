// Altas y cambios de estado desde las pantallas reales de compras, obras, clientes, inventario y reportes.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ClientesFinanzasReal from '../src/ClientesFinanzasReal';
import InventoryReal from '../src/InventoryReal';
import ObrasReal from '../src/ObrasReal';
import PurchasesReal from '../src/PurchasesReal';
import ReportesReal from '../src/ReportesReal';
import { backend, sesion, simularCanvas } from './helpers';

const campo = (n) => document.querySelector(`[name="${n}"]`);
const poner = (n, value) => fireEvent.change(campo(n), { target: { value } });
const enviar = (n) => fireEvent.submit(campo(n).closest('form'));
const articulo = { id: 9, codigo_interno: 'GAS', nombre: 'Gas', categoria: 'G', unidad_medida: 'Kg', stock_disponible: '5.00', stock_minimo: '1.00', precio_lista_vigente: 5000, ultimo_costo: 4000 };

describe('Compras', () => {
  // A04 | Alta de proveedor y de documento con su detalle | Ambos se envían con montos enteros y RUT normalizado | El total no lo calcula el cliente; un 400 se muestra y permite reintentar
  it('registra proveedor y documento', async () => {
    sesion('Administración');
    let estado = 201;
    const api = backend({
      'get compras/proveedores/': [200, [{ id: 1, rut: '76-1', razon_social: 'Prov' }]], 'get compras/documentos/': [200, []],
      'get logistica/articulos/': [200, [articulo]], 'post compras/proveedores/': [201, {}],
      'post compras/documentos/': () => [estado, estado === 201 ? { id: 2, total_final: 2380 } : { folio: ['Duplicado'] }],
    });
    const user = userEvent.setup();
    render(<PurchasesReal />);
    await waitFor(() => expect(api.llamadas.length).toBeGreaterThanOrEqual(3));
    await user.click(screen.getByRole('tab', { name: 'Proveedores' }));
    await user.click(screen.getByRole('button', { name: '+ Nuevo proveedor' }));
    poner('rut', '76.222.222-2');
    poner('razon_social', 'Frío Sur');
    poner('direccion', 'Ruta 5');
    poner('banco', 'Estado');
    poner('tipo_cuenta', campo('tipo_cuenta').options[1].value);
    poner('numero_cuenta', '123');
    enviar('rut');
    await waitFor(() => expect(api.de('post', 'compras/proveedores/')).toHaveLength(1));
    expect(api.de('post', 'compras/proveedores/')[0].cuerpo).toMatchObject({ rut: '76222222-2', razon_social: 'Frío Sur' });

    await user.click(screen.getByRole('tab', { name: 'Documentos' }));
    await user.click(screen.getByRole('button', { name: '+ Registrar documento' }));
    poner('id_proveedor', '1');
    poner('folio', 'F-10');
    await user.selectOptions(document.querySelector('[id^="compra-articulo-"]'), '9');
    fireEvent.change(document.querySelector('[id^="compra-cantidad-"]'), { target: { value: '2' } });
    fireEvent.change(document.querySelector('[id^="compra-costo-"]'), { target: { value: '1000' } });
    estado = 400;
    enviar('folio');
    expect(await screen.findByText(/Duplicado/)).toBeInTheDocument();
    estado = 201;
    enviar('folio');
    await waitFor(() => expect(api.de('post', 'compras/documentos/')).toHaveLength(2));
    const { cuerpo } = api.de('post', 'compras/documentos/')[1];
    expect(cuerpo.detalles[0]).toMatchObject({ id_articulo: 9, costo_base: 1000 });
    expect(cuerpo).not.toHaveProperty('total_final');
  });
});

describe('Obras', () => {
  const obra = { id: 4, id_cliente: 1, id_tecnico: 7, id_presupuesto: null, estado: 'En proceso', tipo_servicio: 'Mantención', costo_hora_tecnico: 15000 };
  const rutas = {
    'get obras/obras/': [200, [obra]], 'get obras/lookups/clientes/': [200, [{ id: 1, razon_social: 'Frutícola', rut: '1-9' }]],
    'get core/lookups/tecnicos/': [200, [{ id_usuario: 7, username: 'tec', first_name: 'Juan', last_name: 'P' }]],
    'get obras/presupuestos/': [200, []], 'post obras/obras/': [201, { id: 5 }],
    'patch obras/obras/4/': () => [422, { errores: ['Falta hoja firmada'] }],
  };

  // A04 | Creación de obra y cierre rechazado | La obra se crea y el 422 muestra la condición pendiente | El botón no queda bloqueado
  it('crea una obra y explica por qué no puede cerrarse', async () => {
    sesion('Supervisor de Obras');
    const api = backend(rutas);
    simularCanvas();
    HTMLCanvasElement.prototype.getContext.mockReturnValue({ setTransform() {}, fillRect() {} });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<MemoryRouter><ObrasReal /></MemoryRouter>);
    await screen.findAllByText(/Frutícola/);
    await user.click(screen.getAllByRole('button', { name: /nueva obra/i })[0]);
    poner('id_cliente', '1');
    poner('tipo_servicio', 'Proyecto frío');
    enviar('tipo_servicio');
    await waitFor(() => expect(api.de('post', 'obras/obras/')).toHaveLength(1));
    expect(api.de('post', 'obras/obras/')[0].cuerpo).toMatchObject({ id_cliente: 1, tipo_servicio: 'Proyecto frío' });
    await user.click((await screen.findAllByRole('button', { name: /Ver \/ Gestionar|Seleccionada/ }))[0]);
    await user.click(await screen.findByRole('tab', { name: 'Cierre' }));
    const estado = document.getElementById('obra-edit-estado');
    fireEvent.change(estado, { target: { value: 'Finalizada' } });
    fireEvent.submit(estado.closest('form'));
    expect(await screen.findByText(/Falta hoja firmada/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar estado' })).toBeEnabled();
  });

  // A01 | Consulta solo lee obras | Ve el listado | No hay botón para crear
  it('no ofrece edición a Consulta', async () => {
    sesion('Consulta');
    backend(rutas);
    render(<MemoryRouter><ObrasReal /></MemoryRouter>);
    await screen.findAllByText(/Frutícola/);
    expect(screen.queryByRole('button', { name: /nueva obra/i })).toBeNull();
  });
});

describe('Clientes y presupuestos', () => {
  // A04 | Alta de cliente y rechazo de presupuesto | Se normaliza el RUT y el rechazo se confirma | RUT inválido no envía nada y cancelar la confirmación no cambia el estado
  it('registra clientes y rechaza presupuestos', async () => {
    sesion('Administración');
    const api = backend({
      'get obras/clientes/': [200, []], 'get core/lookups/tecnicos/': [200, []], 'post obras/clientes/': [201, { id: 2 }],
      'get obras/presupuestos/': [200, [{ id: 3, id_cliente: 1, estado: 'Pendiente', precio_venta_neto: 100, monto_total: 119 }]],
      'patch obras/presupuestos/3/': [200, {}], 'get obras/obras/': [200, []],
    });
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<MemoryRouter><ClientesFinanzasReal /></MemoryRouter>);
    await user.click(screen.getByRole('tab', { name: 'Presupuestos' }));
    const rechazar = (await screen.findAllByRole('button', { name: 'Rechazar' }))[0];
    await user.click(rechazar);
    expect(api.de('patch', 'obras/presupuestos/3/')).toHaveLength(0);
    confirmar.mockReturnValue(true);
    await user.click(rechazar);
    expect(await screen.findByText(/actualizado a Rechazado/)).toBeInTheDocument();
    expect(api.de('patch', 'obras/presupuestos/3/')[0].cuerpo).toEqual({ estado: 'Rechazado' });

    await user.click(screen.getByRole('tab', { name: 'Clientes' }));
    await user.click(screen.getByRole('button', { name: '+ Nuevo cliente' }));
    poner('rut', '1');
    poner('razon_social', 'Nueva SpA');
    poner('giro', 'Frío');
    enviar('rut');
    expect(api.de('post', 'obras/clientes/')).toHaveLength(0);
    poner('rut', '76.333.333-3');
    enviar('rut');
    expect(await screen.findByText(/Cliente #2 registrado/)).toBeInTheDocument();
    expect(api.de('post', 'obras/clientes/')[0].cuerpo).toMatchObject({ rut: '76333333-3' });
  });
});

describe('Inventario y reportes', () => {
  // A04 | Ingreso a Cardex desde inventario | Se envía con client_uuid y precio entero | Cantidad 0 no genera petición
  it('registra un ingreso', async () => {
    const api = backend({
      'get logistica/articulos/': [200, [articulo]], 'get logistica/cardex/': [200, []], 'post logistica/cardex/': [201, {}],
    });
    render(<InventoryReal role="Administrador General" />);
    await waitFor(() => expect(campo('id_articulo').options.length).toBeGreaterThan(1));
    poner('id_articulo', '9');
    poner('cantidad', '0');
    poner('precio_unitario', '1500');
    enviar('cantidad');
    expect(api.de('post', 'logistica/cardex/')).toHaveLength(0);
    poner('cantidad', '2');
    enviar('cantidad');
    expect(await screen.findByText(/Ingreso registrado/)).toBeInTheDocument();
    const { cuerpo } = api.de('post', 'logistica/cardex/')[0];
    expect(cuerpo).toMatchObject({ tipo_movimiento: 'Ingreso', precio_unitario: 1500 });
    expect(cuerpo.client_uuid).toBeTruthy();
  });

  // A01 | Exportación de Cardex a Excel | Descarga el archivo con autenticación | Un 403 muestra aviso
  it('exporta el Cardex', async () => {
    sesion('Consulta');
    let estado = 200;
    const api = backend({
      'get reportes/rentabilidad-obras/': [200, []], 'get reportes/alertas-stock/': [200, []],
      'get logistica/cardex/': [200, []], 'get logistica/articulos/': [200, []], 'get obras/obras/': [200, []],
      'get reportes/dashboard-kpis/': [200, {}],
      'get reportes/exportar/cardex-excel/': () => [estado, new Blob(['x'])],
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<ReportesReal />);
    const boton = await screen.findByRole('button', { name: /excel/i });
    await user.click(boton);
    await waitFor(() => expect(clic).toHaveBeenCalled());
    expect(api.de('get', 'reportes/exportar/cardex-excel/')[0].config.headers.Authorization).toBe('Bearer a.b.c');
    estado = 403;
    await user.click(boton);
    expect(await screen.findByText(/permiso/)).toBeInTheDocument();
  });
});
