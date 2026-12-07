# Mis Finanzas – App de gestión de finanzas personales

Proyecto de semestre: Estándares y Métricas + Ingeniería Web (UMB).
Integrantes: Jose Navia y Sebastián Gutiérrez.

## ## Demo en línea
Probar sin instalar nada: https://juan113-web.github.io/mis-finanzas/login.html (usuario demo: demo@finanzas.com / clave1234). La demo vive en la carpeta `docs/` y simula el servidor en el navegador; la app completa con Node.js y base de datos está en `src/` y `public/`.

Funcionalidades
- Registro e inicio de sesión (contraseñas cifradas con bcrypt)
- Registro, edición y eliminación de ingresos y gastos
- Categorías por defecto y categorías propias
- Presupuesto mensual por categoría con alertas al 80 % y al 100 %
- Panel con indicadores y gráficas (Chart.js)
- Exportación de movimientos a CSV
- Endpoint de métricas de calidad: `/api/metricas`

## Tecnologías
- Frontend: HTML5, CSS3, JavaScript, Chart.js
- Backend: Node.js + Express
- Base de datos: SQLite (por defecto) o MySQL 8 / MariaDB

## Versión portable (Windows, sin instalar nada)
En **Releases** está `MisFinanzas.zip`: descomprimir y abrir `INICIAR.bat`.
Trae Node.js incluido y usa SQLite (la base de datos queda en `app/data/finanzas.db`).
Usuario demo: `demo@finanzas.com` / `clave1234`.

## Ejecutar desde el código
```
npm install
npm start
```
Por defecto usa SQLite (no requiere MySQL). Abrir http://localhost:3000

## Instalación con MySQL (XAMPP)
Poner `DB_CLIENT=mysql` en el archivo `.env`.

1. Instalar [Node.js](https://nodejs.org) 18 o superior y MySQL (por ejemplo con XAMPP o MySQL Workbench).
2. Crear la base de datos ejecutando `database/finanzas_db.sql` en MySQL.
3. Copiar `.env.example` como `.env` y poner el usuario y la contraseña de MySQL.
4. En la carpeta del proyecto:
   ```
   npm install
   npm start
   ```
5. Abrir http://localhost:3000, crear una cuenta y empezar a registrar movimientos.

## Export de la base de datos (para la entrega)
```
mysqldump -u root -p finanzas_db > finanzas_db_export.sql
```
(En MySQL Workbench: Server › Data Export.)

## Normas aplicadas
| Norma | Dónde se aplica |
|---|---|
| ISO/IEC 25010 (calidad del producto) | Funcionalidad completa, manejo centralizado de errores (fiabilidad), diseño responsive (usabilidad) |
| ISO/IEC 25012 (calidad de datos) | `src/validaciones.js` y restricciones `CHECK`, `UNIQUE` y llaves foráneas en la BD: montos > 0, fechas válidas y no futuras, sin presupuestos duplicados |
| ISO/IEC 27001 / 27002 (seguridad) | Hash bcrypt, política de contraseñas, bloqueo tras 5 intentos fallidos, sesiones httpOnly, consultas parametrizadas (anti SQL injection), escape de HTML (anti XSS), cabeceras de seguridad |
| ISO 9241-11 / 110 (usabilidad) | Mensajes de confirmación y error claros, confirmación antes de eliminar, formularios con etiquetas y valores por defecto |
| ISO/IEC 25023 (métricas) | `/api/metricas`: tiempo de respuesta promedio y máximo, tasa de errores |
| ISO/IEC 29110 (ciclo de vida, entidades pequeñas) | Estructura del proyecto por capas y documentación |

## Estructura
```
database/finanzas_db.sql   Script de la base de datos
src/server.js              Servidor Express
src/db.js                  Conexión MySQL
src/middleware.js          Control de acceso y métricas
src/validaciones.js        Reglas de calidad de datos
src/routes/auth.js         Registro / login / logout
src/routes/finanzas.js     Movimientos, presupuestos, resumen, CSV, métricas
public/                    Interfaz (login.html, app.html, css, js)
```
