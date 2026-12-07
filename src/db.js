// Selección del motor de base de datos:
//  - DB_CLIENT=mysql  -> MySQL / MariaDB (versión con XAMPP)
//  - por defecto      -> SQLite embebido (versión portable .exe, no requiere instalar nada)
if ((process.env.DB_CLIENT || 'sqlite').toLowerCase() === 'mysql') {
  const mysql = require('mysql2/promise');
  module.exports = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'finanzas_db',
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
    charset: 'utf8mb4'
  });
} else {
  module.exports = require('./db-sqlite');
}
