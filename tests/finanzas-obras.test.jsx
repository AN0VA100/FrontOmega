import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PagosComprasPanel from '../src/components/compras/PagosComprasPanel';
import WidgetVencimientos from '../src/components/finanzas/WidgetVencimientos';
import ComprobanteAcciones from '../src/components/obras/ComprobanteAcciones';
import ComprobanteInput from '../src/components/obras/ComprobanteInput';
import PanelRentabilidadObra from '../src/components/obras/PanelRentabilidadObra';
import TecnicoGastosReal from '../src/components/obras/TecnicoGastosReal';
import { archivo, backend, sesion, simularCanvas } from './helpers';

const PDF = [37, 80, 68, 70, 45, 49];

describe('WidgetVencimientos', () => {
  // A04 | Alertas con el formato real del backend | Lista cuentas por cobrar y pagar con contraparte, saldo y atraso | Antes quedaba siempre vacío; un 403 muestra alerta
  it('muestra los vencimientos que envía el backend', async () => {
    backend({ 'get obras/alertas-financieras/': [200, {
      fecha_corte: '2026-12-12',
      cuentas_por_cobrar_alerta: [{ cuenta_id: 1, obra_id: 4, cliente_razon_social: 'Frutícola', saldo_pendiente: 5000, fecha_vencimiento: '2026-12-01', dias_para_vencer: -11 }],
      cuentas_por_pagar_alerta: [{ documento_id: 2, folio: 'F-9', proveedor_razon_social: 'Prov', saldo_pendiente: 700, fecha_vencimiento: '2026-12-15', dias_para_vencer: 3 }],
    }] });
    render(<WidgetVencimientos />);
    expect(await screen.findByText('Frutícola')).toBeInTheDocument();
    expect(screen.getByText('11 d atrasado')).toBeInTheDocument();
    expect(screen.getByText('Prov')).toBeInTheDocument();
    expect(screen.getByText('En 3 d')).toBeInTheDocument();
  });

});

describe('Comprobantes', () => {
  // A03 | Subida de comprobante | PDF real se envía como multipart y entrega la URL | Ejecutable renombrado, > 5 MB y URL javascript: devuelta se rechazan
  it('valida antes de subir', async () => {
    let url = 'https://api.cl/media/a.pdf';
    const api = backend({ 'post obras/gastos/comprobante/': () => [201, { url }] });
    const onChange = vi.fn();
    const { container } = render(<ComprobanteInput onChange={onChange} />);
    const input = container.querySelector('input[type=file]');
    const elegir = (f) => fireEvent.change(input, { target: { files: [f] } });
    elegir(archivo('a.pdf', 'application/pdf', [77, 90]));
    expect(await screen.findByRole('alert')).toHaveTextContent(/contenido/);
    elegir(archivo('a.pdf', 'application/pdf', PDF, 6 * 1024 * 1024));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/5 MB/));
    expect(api.llamadas).toHaveLength(0);
    elegir(archivo('a.pdf', 'application/pdf', PDF));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(url));
    url = 'javascript:alert(1)';
    elegir(archivo('a.pdf', 'application/pdf', PDF));
    expect(await screen.findByText(/URL no válida/)).toBeInTheDocument();
  });

  // A10 | Enlace manual y apertura | https abre en pestaña nueva con noopener | javascript: no se acepta ni se abre; referencias de texto no son enlaces
  it('no abre rutas peligrosas', async () => {
    const onChange = vi.fn();
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    const user = userEvent.setup();
    render(<ComprobanteInput onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Enlace o ruta/), { target: { value: 'javascript:alert(1)' } });
    expect(onChange).not.toHaveBeenCalled();
    render(<ComprobanteAcciones gasto={{ ruta_comprobante: 'javascript:alert(1)' }} />);
    expect(screen.queryByRole('button', { name: 'Ver comprobante' })).toBeNull();
    render(<ComprobanteAcciones gasto={{ ruta_comprobante: 'https://api.cl/a.pdf' }} />);
    await user.click(screen.getByRole('button', { name: 'Ver comprobante' }));
    expect(abrir).toHaveBeenCalledWith('https://api.cl/a.pdf', '_blank', 'noopener,noreferrer');
    render(<ComprobanteAcciones gasto={{}} />);
    expect(screen.getByText('Sin comprobante')).toBeInTheDocument();
  });
});

describe('TecnicoGastosReal', () => {
  const obras = [{ id: 4, id_tecnico: 7, tipo_servicio: 'Mantención', estado: 'En proceso' }, { id: 5, id_tecnico: 8, tipo_servicio: 'Ajena', estado: 'En proceso' }];

  // A01 | Rendición del técnico | Solo ve su obra, envía monto entero y el gasto aparece pendiente | Sin columnas de costos; monto 0 y 403 muestran error sin bloquear
  it('rinde gastos solo en obras propias', async () => {
    sesion('Técnico');
    let status = 201;
    const api = backend({
      'get obras/obras/': [200, obras], 'get obras/4/gastos/': [200, []], 'post obras/4/gastos/': () => [status, {}],
    });
    const user = userEvent.setup();
    render(<TecnicoGastosReal />);
    await screen.findByLabelText('Obra asignada');
    expect(screen.queryByText(/Ajena/)).toBeNull();
    const form = () => screen.getByLabelText('¿En qué gastaste?').closest('form');
    await user.type(screen.getByLabelText('¿En qué gastaste?'), 'Peaje ruta 5');
    await user.type(screen.getByLabelText(/Monto en pesos/), '0');
    fireEvent.submit(form());
    expect(await screen.findByRole('alert')).toHaveTextContent(/entero positivo/);
    await user.clear(screen.getByLabelText(/Monto en pesos/));
    await user.type(screen.getByLabelText(/Monto en pesos/), '-3.500');
    status = 403;
    fireEvent.submit(form());
    expect(await screen.findByText(/no tiene permiso/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar gasto pendiente' })).toBeEnabled();
    status = 201;
    fireEvent.submit(form());
    expect(await screen.findByText(/pendiente de aprobación por Administración/)).toBeInTheDocument();
    expect(api.de('post', 'obras/4/gastos/').at(-1).cuerpo).toMatchObject({ monto: 3500, descripcion: 'Peaje ruta 5' });
  });
});

describe('PanelRentabilidadObra', () => {
  const rent = {
    resumen_rentabilidad: { ingreso_neto: 100000, costo_total_real: 40000, utilidad_neta_real: 60000, margen_real_porcentaje: 60 },
    comparativa_partidas: { materiales: { monto_cotizado: 1, monto_ejecutado: 2, desviacion_clp: 1 } },
    alertas: { alerta_sobrecosto: false }, flujo_caja: { liquidez_caja: 12345 }, estado_cuenta: { saldo_pendiente: 9 },
  };
  const gastos = [{ id: 3, descripcion: 'Flete', monto: 100, fecha_gasto: '2026-12-01', estado_aprobacion: 'PENDIENTE' }];
  const rutas = { 'get obras/4/rentabilidad/': [200, rent], 'get obras/4/gastos/': [200, gastos], 'patch obras/gastos/3/validar/': [200, {}] };

  // A01 | Aprobación de gastos y liquidez | Administración aprueba y ve la liquidez real | Supervisor no ve Aprobar/Rechazar y Consulta tampoco el formulario de rendición
  it('muestra acciones según rol', async () => {
    const api = backend(rutas);
    const user = userEvent.setup();
    const admin = render(<PanelRentabilidadObra obraId={4} rol="Administración" />);
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText(/Gasto aprobado/)).toBeInTheDocument();
    expect(api.de('patch', 'obras/gastos/3/validar/')[0].cuerpo).toEqual({ estado_aprobacion: 'APROBADO' });
    expect(admin.container.textContent).toContain('12.345');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: 'Rechazar' }));
    expect(api.de('patch', 'obras/gastos/3/validar/')).toHaveLength(1);
    admin.unmount();
    const sup = render(<PanelRentabilidadObra obraId={4} rol="Supervisor de Obras" />);
    await screen.findByText('Flete');
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(screen.getByText('Rendir gasto operacional')).toBeInTheDocument();
    sup.unmount();
    render(<PanelRentabilidadObra obraId={4} rol="Consulta" />);
    await screen.findByText('Flete');
    expect(screen.queryByText('Rendir gasto operacional')).toBeNull();
  });

  // A05 | Error del servidor | No aplica | Un 500 muestra un mensaje genérico sin trazas
  it('oculta detalles de un 500', async () => {
    backend({ 'get obras/4/rentabilidad/': [500, 'Traceback'], 'get obras/4/gastos/': [200, []] });
    render(<PanelRentabilidadObra obraId={4} rol="Administración" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('error 500');
  });
});

describe('PagosComprasPanel', () => {
  const docs = [{ id: 2, tipo_documento: 'Factura', folio: 'F-9', total_final: 1000 }];
  const resumen = { total_final: 1000, total_pagado: 0, saldo_pendiente: 1000, estado_pago: 'PENDIENTE', pagos: [{ id: 8, monto: 10, estado: 'ACTIVO', fecha_pago: '2026-12-01' }] };
  const rutas = {
    'get compras/documentos/2/pagos/': [200, resumen], 'post compras/documentos/2/pagos/': [201, {}],
    'post compras/pagos/8/anular/': [200, {}],
  };

  // A04 | Pago total y anulación con motivo | Autocompleta el saldo, registra y anula | Monto sobre el saldo se recorta y el motivo corto mantiene el botón deshabilitado
  it('registra y anula pagos', async () => {
    sesion('Administración');
    const api = backend(rutas);
    const user = userEvent.setup();
    render(<PagosComprasPanel documentos={docs} />);
    const monto = await screen.findByLabelText('Monto (CLP)');
    await user.type(monto, '5000');
    expect(monto).toHaveValue(1000);
    await user.selectOptions(screen.getByLabelText('Tipo'), 'PAGO_TOTAL');
    fireEvent.submit(screen.getByLabelText('Monto (CLP)').closest('form'));
    expect(await screen.findByText(/Pago registrado/)).toBeInTheDocument();
    expect(api.de('post', 'compras/documentos/2/pagos/')[0].cuerpo).toMatchObject({ monto: 1000, tipo_pago: 'PAGO_TOTAL' });
    await user.click(screen.getByRole('button', { name: /Ver historial/ }));
    await user.click(screen.getByRole('button', { name: 'Anular' }));
    await user.type(screen.getByLabelText(/Motivo de anulación/), 'no');
    expect(screen.getByRole('button', { name: 'Confirmar anulación' })).toBeDisabled();
    await user.type(screen.getByLabelText(/Motivo de anulación/), ' corresponde');
    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }));
    expect(await screen.findByText(/Pago anulado/)).toBeInTheDocument();
  });

  // A01 | Bodega consulta pagos sin gestionarlos | Ve saldo e historial | Sin formulario ni botón Anular
  it('solo lectura para Bodega', async () => {
    sesion('Bodega/Logística');
    backend(rutas);
    const user = userEvent.setup();
    render(<PagosComprasPanel documentos={docs} />);
    await user.click(await screen.findByRole('button', { name: /Ver historial/ }));
    expect(screen.queryByLabelText('Monto (CLP)')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Anular' })).toBeNull();
  });
});
