# Frontend de Proyecto Omega (React + Vite)

**Documentación actualizada:** consulta [README principal](../README.md) para la guía paso a paso de Javier y otros colaboradores.

- Instalar dependencias: `npm ci` desde `Frontend/`.
- Ejecutar compilación: `npm run build`.
- Servidor de desarrollo: `npm run dev` y abrir `http://127.0.0.1:5500`.
- **Importante:** Django debe estar ejecutándose en `http://127.0.0.1:8001`; Vite redirige `/api/` a esa dirección.
- Pantallas reales: Dashboard, Inventario, Compras, Clientes/Presupuestos y Reportes. Obras aún está parcialmente integrado. La vista de técnicos/offline sigue en desarrollo.
- CSS activos desde `src/main.jsx`: `styles.css`, `react-overrides.css`, `nielsen-quickfix.css` y `omega-visual-v2.css`.
- `npm run preview` no incluye automáticamente el proxy de desarrollo para Django.

**Para ver la versión actualizada en GitHub debes seleccionar `feature/compras-react`, no `main`, hasta que se incorpore el PR.**

## Pruebas

Instrucciones, matriz OWASP y fichas de cada test: [TESTING_README.md](../TESTING_README.md).
