import Dexie from 'dexie';

export const db = new Dexie('OmegaTerrenoDB');

db.version(1).stores({
  // Cola transaccional idempotente
  syncQueue: '++id, client_uuid, tipo, estado, obra_id, creado_en',
  // Caché local para operar dentro de cámaras frigoríficas sin señal
  obrasCache: 'id, label, cliente, tipo_servicio',
  articulosCache: 'id, codigo_interno, nombre, unidad_medida, stock_disponible, ultimo_costo',
});

export const TIPO_OPERACION = {
  EGRESO_MATERIAL: 'EGRESO_MATERIAL',
  HORAS_TRABAJADAS: 'HORAS_TRABAJADAS',
  HOJA_SERVICIO: 'HOJA_SERVICIO',
  SOLICITUD_PRESUPUESTO: 'SOLICITUD_PRESUPUESTO',
};

export const ESTADO_COLA = {
  PENDIENTE: 'PENDIENTE',
  SINCRONIZANDO: 'SINCRONIZANDO',
  ERROR: 'ERROR',
};