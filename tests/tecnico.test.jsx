import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MobileLayout from '../src/components/tecnico/MobileLayout';
import Technician from '../src/Technician';
import { seed } from '../src/data';
import { db } from '../src/offline/db';
import { archivo, backend, enLinea, JPG, PNG, sesion, simularCanvas } from './helpers';

vi.mock('react-signature-canvas', async () => {
  const { forwardRef, useImperativeHandle, useRef } = await import('react');
  return {
    default: forwardRef(function Firma({ onEnd }, ref) {
      const vacia = useRef(true);
      useImperativeHandle(ref, () => ({
        isEmpty: () => vacia.current,
        toDataURL: () => 'data:image/png;base64,AAAA',
        clear: () => { vacia.current = true; },
      }));
      return <button type="button" onClick={() => { vacia.current = false; onEnd(); }}>firmar aquí</button>;
    }),
  };
});

const obras = [{ id: 4, label: 'Obra #4 - Frutícola', cliente: 'Frutícola', tipo_servicio: 'Mantención' }];
const articulos = [{ id: 9, codigo_interno: 'GAS', nombre: 'Gas', unidad_medida: 'Kg', stock_disponible: '5.00' }];
const rutas = {
  'get obras/lookups/mis-obras/': [200, obras], 'get logistica/lookups/articulos-activos/': [200, articulos],
  'post logistica/cardex/': [201, {}], 'post obras/horas-trabajadas/': [201, {}],
  'post obras/hojas-servicio/evidencia/': [201, { url: 'https://api.cl/media/x.jpg' }], 'post obras/hojas-servicio/': [201, {}],
};
const abrir = async (user, nombre) => {
  const boton = await screen.findByRole('button', { name: new RegExp(nombre) });
  await waitFor(() => expect(boton).toBeEnabled());
  await user.click(boton);
};

beforeEach(async () => {
  await Promise.all([db.syncQueue.clear(), db.obrasCache.clear(), db.articulosCache.clear()]);
  sesion('Técnico');
});

describe('Portal técnico', () => {
  // A04 | E2E en línea de material y horas | Egreso y horas se envían con client_uuid sin costo ni tarifa visible | Stock insuficiente y horas > 24 no generan petición
  it('registra material y horas', async () => {
    const api = backend(rutas);
    enLinea(true);
    const user = userEvent.setup();
    const { container } = render(<MobileLayout back={() => {}} />);
    await abrir(user, 'Agregar Material');
    const cantidad = screen.getByLabelText(/Cantidad utilizada/);
    await user.clear(cantidad);
    await user.type(cantidad, '6');
    fireEvent.submit(cantidad.closest('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Stock insuficiente');
    await user.clear(cantidad);
    await user.type(cantidad, '-2e');
    expect(cantidad).toHaveValue(2);
    fireEvent.submit(cantidad.closest('form'));
    expect(await screen.findByText(/descontado del Cardex/)).toBeInTheDocument();
    expect(api.de('post', 'logistica/cardex/')[0].cuerpo).toMatchObject({ cantidad: '2.00', precio_unitario: 0 });
    expect(api.de('post', 'logistica/cardex/')[0].cuerpo.client_uuid).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\s?\d/);

    await abrir(user, 'Registrar Horas');
    const horas = screen.getByLabelText(/Cantidad de horas/);
    await user.clear(horas);
    await user.type(horas, '30');
    expect(horas).toHaveValue(24);
    await user.clear(horas);
    fireEvent.submit(horas.closest('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/entre 0.1 y 24/);
    await user.click(screen.getByRole('button', { name: '4.0 hrs' }));
    fireEvent.submit(horas.closest('form'));
    expect(await screen.findByText(/imputadas correctamente/)).toBeInTheDocument();
    expect(api.de('post', 'obras/horas-trabajadas/')[0].cuerpo).not.toHaveProperty('costo_hora');
  });

  // A04 | E2E offline de hoja de servicio: cámara, compresión, firma, cola y reconexión | Se guarda con UUID y al volver la red sube foto y hoja | Sin foto o sin firma no se encola
  it('cierra la hoja sin señal y sincroniza después', async () => {
    const api = backend(rutas);
    const lienzos = simularCanvas();
    enLinea(true);
    const user = userEvent.setup();
    const { container } = render(<MobileLayout back={() => {}} />);
    await screen.findByText(/Folio #4/);
    enLinea(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
    await abrir(user, 'Cerrar Hoja de Servicio');
    const form = () => screen.getByRole('button', { name: /Guardar Hoja Offline/ }).closest('form');
    fireEvent.submit(form());
    expect(await screen.findByRole('alert')).toHaveTextContent(/fotografía/);
    const camara = container.querySelector('input[type=file]');
    expect(camara).toHaveAttribute('capture', 'environment');
    fireEvent.change(camara, { target: { files: [archivo('mala.jpg', 'image/jpeg', PNG)] } });
    expect(await screen.findByText(/no corresponde/)).toBeInTheDocument();
    fireEvent.change(camara, { target: { files: [archivo('foto.jpg', 'image/jpeg', JPG)] } });
    await screen.findByAltText('Evidencia capturada del servicio');
    expect(lienzos[0].ancho).toBe(1920);
    fireEvent.submit(form());
    expect(await screen.findByRole('alert')).toHaveTextContent(/firma/);
    await user.click(screen.getByRole('button', { name: 'firmar aquí' }));
    await user.click(screen.getByRole('button', { name: 'Limpiar firma' }));
    await user.click(screen.getByRole('button', { name: 'firmar aquí' }));
    fireEvent.submit(form());
    expect(await screen.findByText(/guardada en cola offline/)).toBeInTheDocument();
    const [guardado] = await db.syncQueue.toArray();
    expect([guardado.tipo, guardado.estado, guardado.fotoBlob.type]).toEqual(['HOJA_SERVICIO', 'PENDIENTE', 'image/jpeg']);
    expect(api.de('post', 'obras/hojas-servicio/')).toHaveLength(0);
    enLinea(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(api.de('post', 'obras/hojas-servicio/')).toHaveLength(1));
    expect(api.de('post', 'obras/hojas-servicio/')[0].cuerpo).toMatchObject({ client_uuid: guardado.client_uuid, estado_firma: true, ruta_fotografia: 'https://api.cl/media/x.jpg' });
  });

  // A05 | Catálogos desde IndexedDB cuando la API no responde y cola con errores | Se muestran obras cacheadas; el registro fallido se puede descartar | Sin caché informa que no hay obras
  it('funciona con la caché local y muestra la cola', async () => {
    backend({});
    enLinea(false);
    await db.obrasCache.bulkPut(obras);
    await db.articulosCache.bulkPut(articulos);
    await db.syncQueue.add({ client_uuid: 'u-1', tipo: 'EGRESO_MATERIAL', estado: 'ERROR', resumen: 'Egreso fallido', ultimo_error: 'Stock insuficiente', usuario_id: 7, payload: {} });
    const user = userEvent.setup();
    render(<MobileLayout back={() => {}} />);
    expect(await screen.findByText(/Folio #4/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Cola Offline/ }));
    expect(screen.getByText('Egreso fallido')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Descartar registro fallido' }));
    expect(await screen.findByText(/No hay operaciones pendientes/)).toBeInTheDocument();
  });

  // A05 | Separación demo/producción y salida de la vista de gastos | Con sesión se usa MobileLayout real; "Salir de esta vista" vuelve a la obra | Sin sesión se muestra la demo sin llamadas al backend
  it('separa demo de producción', async () => {
    const api = backend({ ...rutas, 'get obras/obras/': [200, []] });
    enLinea(true);
    const user = userEvent.setup();
    const real = render(<Technician back={() => {}} isReal />);
    await user.click(screen.getByRole('button', { name: /Rendir Gastos/ }));
    await user.click(await screen.findByRole('button', { name: 'Salir de esta vista' }));
    expect(screen.getByRole('button', { name: /Rendir Gastos/ })).toBeInTheDocument();
    real.unmount();
    api.llamadas.length = 0;
    render(<Technician demo={seed()} actions={{}} toast={() => {}} back={() => {}} isReal={false} />);
    expect(screen.queryByText('OMEGA TERRENO · FYAG')).toBeNull();
    expect(api.llamadas).toHaveLength(0);
  });
});
