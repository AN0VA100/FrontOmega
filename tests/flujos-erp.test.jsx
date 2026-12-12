import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import FinanzasCobrosReal from '../src/FinanzasCobrosReal';
import ObrasOperaciones from '../src/ObrasOperaciones';
import SolicitudFlujo from '../src/SolicitudFlujo';
import { backend, sesion, simularCanvas } from './helpers';

const obra = { id: 4, id_cliente: 1, id_tecnico: 7, estado: 'En proceso', tipo_servicio: 'Mantención', costo_hora_tecnico: 15000 };
const articulos = [{ id: 9, nombre: 'Gas R404A', unidad_medida: 'Kg', stock_disponible: '5.00', precio_lista_vigente: 5000 }];
const lecturas = {
  'get obras/horas-trabajadas/': [200, [{ id: 1, id_obra: 4, id_tecnico: 7, cantidad_horas: '2.00', costo_hora: 15000 }]],
  'get obras/hojas-servicio/': [200, [{ id: 2, id_obra: 4, estado_firma: true, firma_canvas_base64: 'data:image/png;base64,AA', fecha_registro: '2026-12-01T10:00:00Z' }]],
  'get logistica/articulos/': [200, articulos],
  'get logistica/cardex/': [200, []],
};

describe('ObrasOperaciones', () => {
  // A04 | E2E de operación en obra: horas, materiales y hoja firmada | Cada registro viaja saneado; egreso y hoja con UUID v4 | Sin firma, enlace http o stock excedido no hay petición
  it('registra horas, material y hoja de servicio', async () => {
    sesion('Administrador General');
    simularCanvas();
    HTMLCanvasElement.prototype.getContext.mockReturnValue({ setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, save() {}, restore() {}, clearRect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    HTMLCanvasElement.prototype.setPointerCapture = () => {};
    const api = backend({
      ...lecturas, 'post obras/horas-trabajadas/': [201, {}], 'post logistica/cardex/': [201, {}], 'post obras/hojas-servicio/': [201, {}],
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<ObrasOperaciones obra={obra} sesion={{ nombre_rol: 'Administrador General' }} />);
    await user.type(await screen.findByLabelText('Horas *'), '3');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar horas' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Registrar horas' }));
    expect(await screen.findByText('Horas de trabajo registradas.')).toBeInTheDocument();
    expect(api.de('post', 'obras/horas-trabajadas/')[0].cuerpo).toEqual({ id_obra: 4, id_tecnico: 7, cantidad_horas: '3.00' });

    await user.selectOptions(screen.getByLabelText('Artículo *'), '9');
    const cantidad = screen.getByLabelText('Cantidad utilizada *');
    await user.type(cantidad, '8');
    fireEvent.submit(cantidad.closest('form'));
    expect(await screen.findByText(/No hay existencias suficientes/)).toBeInTheDocument();
    await user.clear(cantidad);
    await user.type(cantidad, '2');
    fireEvent.submit(cantidad.closest('form'));
    expect(await screen.findByText(/descontado\(s\) del inventario/)).toBeInTheDocument();
    expect(api.de('post', 'logistica/cardex/')[0].cuerpo).toMatchObject({ id_obra: 4, tipo_movimiento: 'Egreso', cantidad: '2.00', precio_unitario: 5000 });

    const foto = screen.getByLabelText(/Enlace HTTPS/);
    const hoja = () => fireEvent.submit(foto.closest('form'));
    hoja();
    expect(await screen.findByText(/requiere la firma/)).toBeInTheDocument();
    const lienzo = screen.getByLabelText(/dibujar la firma/);
    fireEvent.pointerDown(lienzo, { pointerId: 1 });
    fireEvent.pointerMove(lienzo, { pointerId: 1 });
    fireEvent.pointerUp(lienzo, { pointerId: 1 });
    fireEvent.change(foto, { target: { value: 'http://inseguro.cl/a.jpg' } });
    hoja();
    expect(await screen.findByText(/comenzar por https/)).toBeInTheDocument();
    fireEvent.change(foto, { target: { value: '' } });
    hoja();
    expect(await screen.findByText(/firmada y guardada/)).toBeInTheDocument();
    expect(api.de('post', 'obras/hojas-servicio/')[0].cuerpo).toMatchObject({ estado_firma: true, firma_canvas_base64: 'data:image/png;base64,AAAA' });
    expect(api.de('post', 'obras/hojas-servicio/')[0].cuerpo.client_uuid).toMatch(/-4[0-9a-f]{3}-/);
  });

  // A01 | El Técnico opera sin ver dinero | Registra materiales con su lista activa (lookup tras 403) | No hay columnas ni textos de costo
  it('oculta costos y tarifas al Técnico', async () => {
    sesion('Técnico');
    simularCanvas();
    HTMLCanvasElement.prototype.getContext.mockReturnValue({ setTransform() {}, fillRect() {} });
    const api = backend({
      ...lecturas, 'get logistica/articulos/': [403, {}], 'get logistica/lookups/articulos-activos/': [200, articulos],
    });
    const { container } = render(<ObrasOperaciones obra={obra} sesion={{ nombre_rol: 'Técnico' }} />);
    await screen.findByText('Horas registradas (1)');
    expect(screen.queryByLabelText(/Costo por hora/)).toBeNull();
    expect(container.textContent).not.toMatch(/Costo por hora|Subtotal|\$\s?\d/);
    expect(api.de('get', 'logistica/cardex/')).toHaveLength(0);
  });

  // A04 | Obra cerrada | Se consultan los registros | No hay formularios de horas, materiales ni firma
  it('bloquea registros en obra finalizada', async () => {
    simularCanvas();
    backend(lecturas);
    render(<ObrasOperaciones obra={{ ...obra, estado: 'Finalizada' }} sesion={{ nombre_rol: 'Administrador General' }} />);
    expect(await screen.findByText(/ya está finalizada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar/ })).toBeNull();
  });
});

describe('FinanzasCobrosReal', () => {
  const cuenta = (extra = {}) => ({ monto_total: 119000, total_abonado: 0, saldo_pendiente: 119000, estado: 'PENDIENTE', esta_vencida: true, fecha_vencimiento: '2026-01-01', pagos: [{ id: 8, monto: 10, estado: 'ACTIVO', tipo_pago: 'ABONO', fecha_pago: '2026-12-01', medio_pago: 'EFECTIVO' }], ...extra });
  const rutas = {
    'get obras/obras/': [200, [obra]], 'get obras/clientes/': [200, [{ id: 1, razon_social: 'Frutícola', rut: '1-9' }]],
    'get obras/presupuestos/': [200, [{ id: 3, id_cliente: 1, estado: 'Pendiente', precio_venta_neto: 100, monto_total: 119 }]],
    'get core/lookups/tecnicos/': [200, [{ id_usuario: 7, first_name: 'Juan', last_name: 'P', rut: '1-9' }]],
    'get obras/4/pagos/': [200, cuenta()], 'post obras/4/pagos/': [201, {}], 'post obras/pagos/8/anular/': [200, {}],
    'post obras/presupuestos/3/aprobar/': [201, { mensaje: 'Aprobado y obra creada.' }],
  };

  // A04 | E2E de cobranza: aprobar, abonar y anular | Abre cuenta, registra pago total por el saldo y anula con motivo | Monto vacío o motivo corto no generan petición
  it('aprueba, cobra y anula', async () => {
    sesion('Administración');
    const api = backend(rutas);
    const user = userEvent.setup();
    render(<MemoryRouter><FinanzasCobrosReal /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Aprobar y abrir cuenta' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar aprobación y crear cuenta' }));
    expect(await screen.findByText('Aprobado y obra creada.')).toBeInTheDocument();
    expect(api.de('post', 'obras/presupuestos/3/aprobar/')[0].cuerpo).toMatchObject({ tipo_servicio: 'Mantención', tecnico_id: null });

    await user.click(await screen.findByRole('button', { name: 'Ver / Cobrar' }));
    const boton = await screen.findByRole('button', { name: 'Registrar pago' });
    fireEvent.submit(boton.closest('form'));
    expect(await screen.findByText(/El monto debe estar entre/)).toBeInTheDocument();
    expect(api.de('post', 'obras/4/pagos/')).toHaveLength(0);
    await user.selectOptions(screen.getByDisplayValue('Abono parcial'), 'PAGO_TOTAL');
    await user.click(boton);
    expect(await screen.findByText(/registrado en Obra #4/)).toBeInTheDocument();
    expect(api.de('post', 'obras/4/pagos/')[0].cuerpo).toMatchObject({ tipo_pago: 'PAGO_TOTAL', monto: 119000 });

    await user.click(screen.getByRole('button', { name: 'Anular' }));
    const motivo = screen.getByRole('textbox', { name: (_, el) => /motivo|anula/i.test(el.placeholder) });
    await user.type(motivo, 'Cheque protestado');
    await user.click(screen.getByRole('button', { name: /Confirmar/ }));
    expect(await screen.findByText(/anulado y saldo restituido/)).toBeInTheDocument();
    expect(api.de('post', 'obras/pagos/8/anular/')[0].cuerpo).toEqual({ motivo_anulacion: 'Cheque protestado' });
  });

  // A05 | Fallo del servidor | No aplica | Un 500 se informa sin detalles internos
  it('informa errores del servidor', async () => {
    backend({ ...rutas, 'get obras/obras/': [500, 'Traceback'] });
    render(<MemoryRouter><FinanzasCobrosReal /></MemoryRouter>);
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('error 500');
  });
});

describe('SolicitudFlujo', () => {
  const solicitud = { id: 3, nombre: 'Ana', empresa: 'Lácteos', tipo_servicio: 'Visita técnica', estado: 'Nueva' };
  const montar = (props, habilitado = true) => render(<MemoryRouter><SolicitudFlujo solicitud={{ ...solicitud, ...props }} habilitado={habilitado} onActualizada={() => {}} /></MemoryRouter>);

  // A01 | Flujo comercial deshabilitado por defecto | Muestra trazabilidad y enlaces oficiales | No ofrece formularios ni llama al backend
  it('es de solo lectura sin habilitación', () => {
    const api = backend({});
    montar({ id_cliente: 1, id_presupuesto: 2, id_obra: 4, presupuesto_monto: 100, presupuesto_estado: 'Aprobado' }, false);
    expect(screen.getByRole('link', { name: 'Ir a Clientes y Finanzas' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(api.llamadas).toHaveLength(0);
  });

  // A04 | Etapas habilitadas con validación y confirmación | RUT y monto válidos generan las peticiones | RUT inválido avisa; Escape cancela sin enviar
  it('valida RUT y exige confirmación', async () => {
    const api = backend({ 'get obras/clientes/': [200, []], 'post obras/solicitudes/3/cliente/': [200, {}], 'post obras/solicitudes/3/presupuesto/': [403, {}] });
    const user = userEvent.setup();
    const primero = montar();
    await user.click(screen.getByRole('button', { name: 'Registrar nuevo' }));
    await user.type(screen.getByLabelText(/RUT del cliente/), '12');
    await user.type(screen.getByLabelText(/Giro/), 'Frío');
    await user.click(screen.getByRole('button', { name: 'Vincular cliente' }));
    expect(screen.getByRole('alert')).toHaveTextContent('12345678-9');
    await user.clear(screen.getByLabelText(/RUT del cliente/));
    await user.type(screen.getByLabelText(/RUT del cliente/), '76.111.111-6');
    await user.click(screen.getByRole('button', { name: 'Vincular cliente' }));
    await waitFor(() => expect(api.de('post', 'obras/solicitudes/3/cliente/')[0].cuerpo).toEqual({ rut: '76111111-6', razon_social: 'Lácteos', giro: 'Frío' }));
    primero.unmount();

    montar({ id_cliente: 1 });
    await user.type(screen.getByLabelText(/Monto estimado/), '-1.000');
    await user.click(screen.getByRole('button', { name: 'Crear presupuesto pendiente' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Crear presupuesto pendiente' }));
    await user.click(screen.getByRole('button', { name: 'Crear presupuesto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/permiso/);
    expect(api.de('post', 'obras/solicitudes/3/presupuesto/')[0].cuerpo).toEqual({ monto_total: 1000 });
  });
});
