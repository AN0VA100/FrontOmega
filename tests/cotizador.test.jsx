import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CotizadorInteligente from '../src/components/obras/CotizadorInteligente';
import { backend, sesion } from './helpers';

const clientes = [{ id: 1, razon_social: 'Frutícola', rut: '76111111-1' }];
const catalogo = [{ id: 9, codigo_interno: 'GAS', nombre: 'Gas R404A', ultimo_costo: 40000, precio_lista_vigente: 50000 }];
const tecnicos = [{ id_usuario: 7, username: 'tec', first_name: 'Juan', last_name: 'Pérez', rut: '1-9' }];
const base = { 'get logistica/lookups/articulos-activos/': [200, catalogo], 'get core/lookups/tecnicos/': [200, tecnicos] };
const aprobado = { id: 5, id_cliente: 1, estado: 'Aprobado', precio_venta_neto: 100000, detalles: [{ id: 1, tipo_item: 'MANO_OBRA', descripcion: 'HH', cantidad: '2', costo_unitario_estimado: 10000 }] };
const semaforo = () => screen.getByText(/Semáforo:/).textContent;
const precio = () => screen.getByLabelText(/Precio de venta neto/);

async function agregarMaterial(user) {
  await user.selectOptions(await screen.findByLabelText('Artículo del catálogo'), '9');
  expect(screen.getByLabelText(/Costo unitario estimado/)).toHaveValue(40000);
  await user.clear(screen.getByLabelText('Cantidad'));
  await user.type(screen.getByLabelText('Cantidad'), '2');
  await user.click(screen.getByRole('button', { name: 'Agregar a la lista' }));
}

describe('CotizadorInteligente', () => {
  // A04 | E2E de cotización: catálogo, recálculo, semáforo y guardado | Autocompleta el último costo, sugiere 120000, pasa de VERDE a ROJO al bajar el precio y guarda cabecera e ítem | No envía totales calculados por el cliente
  it('crea un presupuesto desde cero', async () => {
    sesion('Supervisor de Obras');
    const api = backend({
      ...base,
      'get obras/presupuestos/': [200, []],
      'post obras/presupuestos/': [201, { id: 5 }],
      'post obras/presupuestos/5/detalles/': [201, { id: 1 }],
      'get obras/presupuestos/5/': [200, { id: 5, id_cliente: 1, estado: 'Pendiente', precio_venta_neto: 120000, detalles: [{ id: 1, tipo_item: 'MATERIAL', articulo: 9, articulo_nombre: 'Gas R404A', cantidad: '2.00', costo_unitario_estimado: 40000 }] }],
    });
    const onGuardado = vi.fn();
    const user = userEvent.setup();
    render(<CotizadorInteligente clientes={clientes} onGuardado={onGuardado} />);
    await user.selectOptions(await screen.findByLabelText(/Cliente mandante/), '1');
    await agregarMaterial(user);
    expect(precio()).toHaveValue(120000);
    expect(semaforo()).toMatch('VERDE');
    await user.clear(precio());
    await user.type(precio(), '90000');
    expect(semaforo()).toMatch('ROJO');
    await user.clear(precio());
    await user.type(precio(), '100000');
    expect(semaforo()).toMatch('AMARILLO');
    await user.click(screen.getByRole('button', { name: 'Usar precio sugerido' }));
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
    expect(await screen.findByText('Presupuesto #5 guardado.')).toBeInTheDocument();
    expect(api.de('post', 'obras/presupuestos/')[0].cuerpo).toMatchObject({ id_cliente: 1, precio_venta_neto: 120000, estado: 'Pendiente' });
    expect(api.de('post', 'obras/presupuestos/')[0].cuerpo).not.toHaveProperty('monto_total');
    expect(api.de('post', 'obras/presupuestos/5/detalles/')[0].cuerpo).toEqual({ tipo_item: 'MATERIAL', cantidad: '2.00', costo_unitario_estimado: 40000, articulo: 9 });
    expect(onGuardado).toHaveBeenCalledWith(5);
  });

  // A04 | Teclas y valores prohibidos en la UI | Dígitos se aceptan | -, +, e y decimales en CLP no entran; guardar sin cliente o sin ítems avisa
  it('impide montos inválidos y guardado incompleto', async () => {
    sesion('Administración');
    backend(base);
    const user = userEvent.setup();
    render(<CotizadorInteligente clientes={clientes} />);
    await user.click(await screen.findByRole('button', { name: 'Guardar presupuesto' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Selecciona el cliente');
    await user.selectOptions(screen.getByLabelText(/Cliente mandante/), '1');
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
    expect(screen.getByRole('alert')).toHaveTextContent('al menos un ítem');
    const costo = screen.getByLabelText(/Costo unitario estimado/);
    await user.type(costo, '-1.5e+2');
    expect(costo).toHaveValue(152);
  });

  // A04 | Errores del servidor al guardar | Se puede volver a pulsar Guardar | 400, 403 y timeout muestran mensaje y el botón queda habilitado
  it.each([[400, /costo/], [403, /permiso/], [0, /conexión/]])('no bloquea la UI ante %s', async (status, mensaje) => {
    sesion('Administración');
    backend({ ...base, 'get obras/presupuestos/': [200, []], 'post obras/presupuestos/': [status, status === 400 ? { costo: ['inválido'] } : {}] });
    const user = userEvent.setup();
    render(<CotizadorInteligente clientes={clientes} />);
    await user.selectOptions(await screen.findByLabelText(/Cliente mandante/), '1');
    await agregarMaterial(user);
    await user.click(screen.getByRole('button', { name: 'Guardar presupuesto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
    expect(screen.getByRole('button', { name: 'Guardar presupuesto' })).toBeEnabled();
  });

  // A01 | Presupuesto aprobado y roles sin edición | Se consulta en solo lectura | Sin botones Guardar, Editar, Eliminar ni Aprobar
  it.each([['Administrador General', aprobado], ['Consulta', { ...aprobado, estado: 'Pendiente' }]])('modo solo lectura para %s', async (rol, datos) => {
    sesion(rol);
    backend({ ...base, 'get obras/presupuestos/5/': [200, datos] });
    render(<CotizadorInteligente presupuestoId={5} clientes={clientes} />);
    expect(await screen.findByText(/Solo lectura/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Guardar|Editar|Eliminar|Aprobar/ })).toBeNull();
    expect(precio()).toBeDisabled();
  });

  // A04 | Aprobación desde la UI | Confirma, llama a /aprobar/ con técnico y queda en solo lectura | Si se cancela la confirmación no hay petición
  it('aprueba solo tras confirmar', async () => {
    sesion('Administrador General');
    let estado = 'Pendiente';
    const api = backend({
      ...base,
      'get obras/presupuestos/5/': () => [200, { ...aprobado, estado }],
      'post obras/presupuestos/5/aprobar/': () => { estado = 'Aprobado'; return [201, { obra_id: 3 }]; },
    });
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<CotizadorInteligente presupuestoId={5} clientes={clientes} />);
    await user.selectOptions(await screen.findByLabelText(/Técnico asignado/), '7');
    fireEvent.submit(screen.getByRole('button', { name: 'Aprobar y abrir cuenta' }).closest('form'));
    expect(api.de('post', 'obras/presupuestos/5/aprobar/')).toHaveLength(0);
    confirmar.mockReturnValue(true);
    fireEvent.submit(screen.getByRole('button', { name: 'Aprobar y abrir cuenta' }).closest('form'));
    await waitFor(() => expect(screen.getByText(/Solo lectura/)).toBeInTheDocument());
    expect(api.de('post', 'obras/presupuestos/5/aprobar/')[0].cuerpo).toMatchObject({ tecnico_id: 7, tipo_servicio: 'Mantención' });
  });
});
