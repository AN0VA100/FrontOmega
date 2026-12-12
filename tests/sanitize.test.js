import { describe, expect, it, vi } from 'vitest';
import * as s from '../src/utils/sanitize';
import { mensajeErrorHttp } from '../src/utils/httpErrors';
import { archivo, errorHttp, JPG, PNG, simularCanvas } from './helpers';

const tecla = (props, key, extra = {}) => {
  const e = { key, preventDefault: vi.fn(), ...extra };
  props.onKeyDown(e);
  return e.preventDefault.mock.calls.length > 0;
};

describe('texto e identificadores', () => {
  // A03 | Limpieza de texto libre | Recorta, colapsa espacios y respeta el máximo | Elimina caracteres de control y Null Bytes
  it('limpia texto y multilínea', () => {
    expect(s.limpiarTexto('  a\u0000b\u0007   c  ')).toBe('a b c');
    expect(s.limpiarTexto('x'.repeat(300), 10)).toHaveLength(10);
    expect(s.limpiarTexto(null)).toBe('');
    expect(s.limpiarMultilinea('a\r\nb\u0000\u0008')).toBe('a\nb');
  });

  // A03 | RUT, teléfono y correo | Formatos chilenos válidos se normalizan | Letras, etiquetas y símbolos se descartan o rechazan
  it('sanea RUT, teléfono y correo', () => {
    expect(s.normalizarRut('12.345.678-k<script>')).toBe('12345678-K');
    expect(s.esRutValido('12345678-K')).toBe(true);
    expect(s.esRutValido('123-4')).toBe(false);
    expect(s.filtrarTelefono('+56 (9) 1234-5678<img>')).toBe('+56912345678');
    expect(s.filtrarTelefono('9++9')).toBe('99');
    expect(s.esEmailValido('a@b.cl')).toBe(true);
    expect(s.esEmailValido('a b@c.cl')).toBe(false);
  });

  // A10 | Enlaces de comprobante | Ruta relativa y https aceptados | javascript:, data:, vbscript: y control rechazados
  it('valida rutas seguras', () => {
    expect(s.esRutaSegura('https://x.cl/a.pdf')).toBe(true);
    for (const mala of ['javascript:alert(1)', ' DATA:text/html,x', 'vbscript:x', 'a\u0000b']) {
      expect(s.esRutaSegura(mala)).toBe(false);
    }
  });
});

describe('números', () => {
  // A04 | Bloqueo de teclas y pegado en montos CLP | Dígitos y atajos Ctrl+V permitidos | - + e E . , y pegado decimal o negativo se cancelan
  it('bloquea teclas inválidas en montos enteros', () => {
    const p = s.propsEntero();
    for (const k of ['-', '+', 'e', 'E', '.', ',']) expect(tecla(p, k)).toBe(true);
    expect(tecla(p, '5')).toBe(false);
    expect(tecla(p, 'e', { ctrlKey: true })).toBe(false);
    for (const texto of ['-5', '1.5', '1e3', 'abc']) {
      const e = { clipboardData: { getData: () => texto }, preventDefault: vi.fn() };
      p.onPaste(e);
      expect(e.preventDefault).toHaveBeenCalled();
    }
  });

  // A04 | Saneamiento y parseo estricto | Enteros y decimales de 2 posiciones dentro de rango | NaN, negativos, exponentes, desbordes y horas fuera de 0.1–24 dan vacío o null
  it('parsea montos, cantidades y horas', () => {
    expect(s.sanearEntero('99999999999')).toBe(String(s.MAX_CLP));
    expect(s.sanearEntero('-1')).toBe('');
    expect(s.sanearDecimal('1,239')).toBe('1.23');
    expect(s.parseEntero('1500')).toBe(1500);
    for (const v of ['', ' ', '-1', '1.5', 'NaN', '1e3', '2147483648']) expect(s.parseEntero(v)).toBeNull();
    expect(s.parseDecimal('.5')).toBe(0.5);
    for (const v of ['0', '1.234', '-2', 'Infinity']) expect(s.parseDecimal(v)).toBeNull();
    expect([s.parseHoras('0.1'), s.parseHoras('24')]).toEqual([0.1, 24]);
    for (const v of ['0.09', '24.01', '0', '-3']) expect(s.parseHoras(v)).toBeNull();
    expect(s.propsHoras().max).toBe(24);
    expect(tecla(s.propsDecimal(), 'e')).toBe(true);
  });
});

describe('archivos', () => {
  // A03 | Validación de MIME, extensión, cabecera y peso | JPG, PNG, WebP y PDF auténticos devuelven "" | Renombrados, MIME falso, PDF como evidencia, vacío y > 5/8 MB devuelven error
  it('valida archivos reales', async () => {
    const opc = { maxBytes: s.MAX_COMPROBANTE, pdf: true };
    expect(await s.validarArchivo(archivo('a.png', 'image/png', PNG), opc)).toBe('');
    expect(await s.validarArchivo(archivo('a.pdf', 'application/pdf', [37, 80, 68, 70, 45]), opc)).toBe('');
    expect(await s.validarArchivo(archivo('a.jpg', 'image/jpeg', PNG), opc)).toMatch(/contenido/);
    expect(await s.validarArchivo(archivo('a.exe', 'image/png', PNG), opc)).toMatch(/Formato/);
    expect(await s.validarArchivo(archivo('a.svg', 'image/svg+xml', PNG), opc)).toMatch(/Formato/);
    expect(await s.validarArchivo(archivo('a.pdf', 'application/pdf', [37, 80, 68, 70]), { maxBytes: s.MAX_EVIDENCIA })).toMatch(/Formato/);
    expect(await s.validarArchivo(archivo('a.png', 'image/png', []), opc)).toMatch(/válido/);
    expect(await s.validarArchivo(archivo('a.png', 'image/png', PNG, 6 * s.MB), opc)).toMatch(/5 MB/);
    expect(await s.validarArchivo(archivo('a.png', 'image/png', PNG, 9 * s.MB), { maxBytes: s.MAX_EVIDENCIA })).toMatch(/8 MB/);
  });

  // A03 | Compresión en canvas antes de subir | Foto 4000x3000 queda en 1920x1440 JPEG 0.8 | Si tras comprimir supera 8 MB o el contenido no es imagen, lanza error
  it('comprime la evidencia antes de validar el peso', async () => {
    const lienzos = simularCanvas();
    const r = await s.prepararArchivoParaSubir(archivo('foto.png', 'image/png', PNG, 20 * s.MB), { maxBytes: s.MAX_EVIDENCIA });
    expect(lienzos[0]).toEqual({ ancho: 1920, alto: 1440, tipo: 'image/jpeg', calidad: 0.8 });
    expect([r.nombre, r.blob.type]).toEqual(['foto.jpg', 'image/jpeg']);
    simularCanvas({ peso: 9 * s.MB });
    await expect(s.prepararArchivoParaSubir(archivo('f.jpg', 'image/jpeg', JPG), { maxBytes: s.MAX_EVIDENCIA })).rejects.toThrow(/8 MB/);
    await expect(s.prepararArchivoParaSubir(archivo('f.jpg', 'image/jpeg', PNG), { maxBytes: s.MAX_EVIDENCIA })).rejects.toThrow(/contenido/);
  });
});

describe('payloads de la cola offline', () => {
  const firma = 'data:image/png;base64,AAAA';

  // A04 | Reconstrucción del payload con solo campos del contrato | Egreso, horas y hoja válidos | Campos extra (costo_hora, estado) se descartan
  it('reconstruye payloads válidos', () => {
    expect(s.validarOperacionOffline('EGRESO_MATERIAL', { id_obra: 1, id_articulo: 2, cantidad: '1.5', precio_unitario: 0, x: 1 }))
      .toEqual({ id_obra: 1, id_articulo: 2, tipo_movimiento: 'Egreso', cantidad: '1.50', precio_unitario: 0 });
    expect(s.validarOperacionOffline('HORAS_TRABAJADAS', { id_obra: 1, id_tecnico: 3, cantidad_horas: '2', costo_hora: 9 }))
      .toEqual({ id_obra: 1, id_tecnico: 3, cantidad_horas: '2.00' });
    expect(s.validarOperacionOffline('HOJA_SERVICIO', { id_obra: 1, firma_canvas_base64: firma }).estado_firma).toBe(true);
  });

  // A04 | Rechazo antes de encolar | No aplica | Obra/artículo/cantidad/horas/firma/foto inválidos o tipo desconocido lanzan error
  it('rechaza operaciones imposibles', () => {
    const v = s.validarOperacionOffline;
    expect(() => v('EGRESO_MATERIAL', { id_obra: 0 })).toThrow(/obra/);
    expect(() => v('EGRESO_MATERIAL', { id_obra: 1, id_articulo: 2, cantidad: '-1', precio_unitario: 0 })).toThrow(/cantidad/);
    expect(() => v('HORAS_TRABAJADAS', { id_obra: 1, id_tecnico: 3, cantidad_horas: '25' })).toThrow(/horas/i);
    expect(() => v('HOJA_SERVICIO', { id_obra: 1, firma_canvas_base64: '<svg>' })).toThrow(/firma/);
    expect(() => v('HOJA_SERVICIO', { id_obra: 1, firma_canvas_base64: firma }, new Blob(['x'], { type: 'text/html' }))).toThrow(/fotografía/);
    expect(() => v('BORRAR_TODO', { id_obra: 1 })).toThrow(/desconocido/);
  });
});

describe('mensajes de error HTTP', () => {
  // A05 | El usuario nunca ve trazas ni HTML del servidor | 400/422 muestran el detalle de campos | 401, 403, 429, 500, timeout y sin red dan textos propios
  it('traduce errores sin filtrar detalles internos', () => {
    expect(mensajeErrorHttp(errorHttp(500, '<html>Traceback</html>'))).not.toMatch(/Traceback/);
    expect(mensajeErrorHttp(errorHttp(422, { errores: ['Falta firma'] }))).toBe('Falta firma');
    expect(mensajeErrorHttp(errorHttp(400, { monto: ['Inválido'] }))).toBe('monto: Inválido');
    expect(mensajeErrorHttp(errorHttp(429))).toMatch(/Demasiadas/);
    expect(mensajeErrorHttp(errorHttp(403, { detail: 'You do not have permission' }))).toMatch(/perfil/);
    expect(mensajeErrorHttp(errorHttp(401, {}, { url: 'core/auth/login/' }))).toMatch(/incorrectos/);
    expect(mensajeErrorHttp(errorHttp(401))).toMatch(/sesión/);
    expect(mensajeErrorHttp({ code: 'ECONNABORTED' })).toMatch(/tardó/);
    expect(mensajeErrorHttp({ isAxiosError: true })).toMatch(/conexión/);
    expect(mensajeErrorHttp(errorHttp(404, 'x'))).toMatch(/no existe/);
  });
});
