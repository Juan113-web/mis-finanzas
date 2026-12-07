-- =====================================================
-- Base de datos: App de Gestión de Finanzas Personales
-- Motor: MySQL 8 / MariaDB 10+
-- =====================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS finanzas_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE finanzas_db;

DROP TABLE IF EXISTS presupuestos;
DROP TABLE IF EXISTS movimientos;
DROP TABLE IF EXISTS categorias;
DROP TABLE IF EXISTS usuarios;

-- Usuarios (contraseña guardada como hash bcrypt - ISO/IEC 27002)
CREATE TABLE usuarios (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  nombre        VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  creado_en     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Categorías: usuario_id NULL = categoría general del sistema
CREATE TABLE categorias (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  nombre     VARCHAR(60) NOT NULL,
  tipo       ENUM('ingreso','gasto') NOT NULL,
  usuario_id INT NULL,
  CONSTRAINT fk_cat_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Movimientos (ingresos y gastos) - reglas de calidad de datos ISO/IEC 25012
CREATE TABLE movimientos (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id   INT NOT NULL,
  categoria_id INT NOT NULL,
  tipo         ENUM('ingreso','gasto') NOT NULL,
  monto        DECIMAL(12,2) NOT NULL,
  descripcion  VARCHAR(255) NULL,
  fecha        DATE NOT NULL,
  creado_en    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_monto_positivo CHECK (monto > 0),
  CONSTRAINT fk_mov_usuario   FOREIGN KEY (usuario_id)   REFERENCES usuarios(id)   ON DELETE CASCADE,
  CONSTRAINT fk_mov_categoria FOREIGN KEY (categoria_id) REFERENCES categorias(id),
  INDEX idx_mov_usuario_fecha (usuario_id, fecha)
) ENGINE=InnoDB;

-- Presupuesto mensual por categoría de gasto
CREATE TABLE presupuestos (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id   INT NOT NULL,
  categoria_id INT NOT NULL,
  mes          CHAR(7) NOT NULL,           -- formato AAAA-MM
  monto        DECIMAL(12,2) NOT NULL,
  CONSTRAINT chk_presupuesto_positivo CHECK (monto > 0),
  CONSTRAINT uq_presupuesto UNIQUE (usuario_id, categoria_id, mes),
  CONSTRAINT fk_pre_usuario   FOREIGN KEY (usuario_id)   REFERENCES usuarios(id)   ON DELETE CASCADE,
  CONSTRAINT fk_pre_categoria FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Categorías por defecto
INSERT INTO categorias (nombre, tipo) VALUES
  ('Salario', 'ingreso'),
  ('Freelance', 'ingreso'),
  ('Ventas', 'ingreso'),
  ('Otros ingresos', 'ingreso'),
  ('Alimentación', 'gasto'),
  ('Transporte', 'gasto'),
  ('Vivienda', 'gasto'),
  ('Servicios', 'gasto'),
  ('Educación', 'gasto'),
  ('Salud', 'gasto'),
  ('Entretenimiento', 'gasto'),
  ('Otros gastos', 'gasto');
