-- Generado por herramientas/generar.js desde APPS_SCRIPT.js. Importar en phpMyAdmin (base lstcl_naranjo).
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `USUARIOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `usuario` VARCHAR(255) NULL,
  `nombre` VARCHAR(255) NULL,
  `rol` VARCHAR(255) NULL,
  `pin` VARCHAR(255) NULL,
  `terminales` TEXT NULL,
  `activo` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  `correo` VARCHAR(255) NULL,
  `clave_hash` VARCHAR(255) NULL,
  `sal` VARCHAR(255) NULL,
  `cambiar_clave` VARCHAR(255) NULL,
  `intentos` DECIMAL(18,4) NULL,
  `bloqueado_hasta` VARCHAR(255) NULL,
  `emite_antes` VARCHAR(255) NULL,
  `deposita` VARCHAR(255) NULL,
  KEY `i_usuario` (`usuario`),
  KEY `i_rut` (`rut`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PRODUCTOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `codigo` VARCHAR(255) NULL,
  `nombre` VARCHAR(255) NULL,
  `categoria` VARCHAR(255) NULL,
  `unidad` VARCHAR(255) NULL,
  `precio` DECIMAL(18,4) NULL,
  `orden` DECIMAL(18,4) NULL,
  `activo` VARCHAR(255) NULL,
  `seccion` VARCHAR(255) NULL,
  `nombre_inv` VARCHAR(255) NULL,
  `orden_inv` DECIMAL(18,4) NULL,
  `inv_oculto` VARCHAR(255) NULL,
  `nombre_vis` VARCHAR(255) NULL,
  KEY `i_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `INVENTARIO_MOV` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `codigo` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `destino` VARCHAR(255) NULL,
  `cantidad` DECIMAL(18,4) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `DESPACHO` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `codigo` VARCHAR(255) NULL,
  `producto` VARCHAR(255) NULL,
  `unidad` VARCHAR(255) NULL,
  `salida` DECIMAL(18,4) NULL,
  `retorno` DECIMAL(18,4) NULL,
  `obs` TEXT NULL,
  `actualizado_por` VARCHAR(255) NULL,
  `actualizado` VARCHAR(255) NULL,
  `salida_un` DECIMAL(18,4) NULL,
  `retorno_un` DECIMAL(18,4) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`),
  KEY `i_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `DOCUMENTOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `folio_key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `total` DECIMAL(18,4) NULL,
  `condicion_dte` VARCHAR(255) NULL,
  `terminal` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `importado` VARCHAR(255) NULL,
  KEY `i_folio_key` (`folio_key`),
  KEY `i_fecha` (`fecha`),
  KEY `i_rut` (`rut`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `VENTAS_DETALLE` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `linea_key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `codigo` VARCHAR(255) NULL,
  `producto` VARCHAR(255) NULL,
  `cantidad` DECIMAL(18,4) NULL,
  `precio` DECIMAL(18,4) NULL,
  `total` DECIMAL(18,4) NULL,
  `neto` DECIMAL(18,4) NULL,
  `terminal` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `categoria` VARCHAR(255) NULL,
  `pago` VARCHAR(255) NULL,
  `es_guia` VARCHAR(255) NULL,
  `importado` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_folio_key` (`folio_key`),
  KEY `i_codigo` (`codigo`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PAGOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `forma` VARCHAR(255) NULL,
  `banco` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `referencia` VARCHAR(255) NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `cheque_numero` VARCHAR(255) NULL,
  `cheque_fecha` VARCHAR(255) NULL,
  `cheque_titular` VARCHAR(255) NULL,
  KEY `i_folio_key` (`folio_key`),
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `DESCUENTOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `motivo` TEXT NULL,
  `estado` VARCHAR(255) NULL,
  `solicitado_por` VARCHAR(255) NULL,
  `autorizado_por` VARCHAR(255) NULL,
  `resuelto` VARCHAR(255) NULL,
  KEY `i_folio_key` (`folio_key`),
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `COBRANZA` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `forma` VARCHAR(255) NULL,
  `banco` VARCHAR(255) NULL,
  `referencia` VARCHAR(255) NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `adjuntos` TEXT NULL,
  `cheque_numero` VARCHAR(255) NULL,
  `cheque_fecha` VARCHAR(255) NULL,
  `cheque_titular` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`),
  KEY `i_rut` (`rut`),
  KEY `i_folio_key` (`folio_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PROVEEDORES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `proveedor` VARCHAR(255) NULL,
  `documento` TEXT NULL,
  `folio` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `forma` VARCHAR(255) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `adjuntos` TEXT NULL,
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CONSUMO` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `forma` VARCHAR(255) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CONTEO_EFECTIVO` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `key` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `b20000` DECIMAL(18,4) NULL,
  `b10000` DECIMAL(18,4) NULL,
  `b5000` DECIMAL(18,4) NULL,
  `b2000` DECIMAL(18,4) NULL,
  `b1000` DECIMAL(18,4) NULL,
  `monedas` DECIMAL(18,4) NULL,
  `m500` DECIMAL(18,4) NULL,
  `m100` DECIMAL(18,4) NULL,
  `m50` DECIMAL(18,4) NULL,
  `m10` DECIMAL(18,4) NULL,
  `caja_chica` DECIMAL(18,4) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CLIENTES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `rut` VARCHAR(255) NULL,
  `razon_social` VARCHAR(255) NULL,
  `condicion` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `alias` TEXT NULL,
  `actualizado` VARCHAR(255) NULL,
  KEY `i_rut` (`rut`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CREDITOS_CARGA` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `folio_key` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  `cliente_excel` TEXT NULL,
  `tipo` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `condicion` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `recepcion` TEXT NULL,
  `metodo` TEXT NULL,
  `obs` TEXT NULL,
  `cargado` VARCHAR(255) NULL,
  `base` VARCHAR(255) NULL,
  `cheque_numero` VARCHAR(255) NULL,
  `cheque_banco` VARCHAR(255) NULL,
  `cheque_fecha` VARCHAR(255) NULL,
  KEY `i_folio_key` (`folio_key`),
  KEY `i_rut` (`rut`),
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `DEVOLUCIONES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `origen` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `codigo` VARCHAR(255) NULL,
  `producto` VARCHAR(255) NULL,
  `unidad` VARCHAR(255) NULL,
  `cantidad` DECIMAL(18,4) NULL,
  `nota_credito` VARCHAR(255) NULL,
  `motivo` TEXT NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `adjuntos` TEXT NULL,
  `monto` DECIMAL(18,4) NULL,
  `rut` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_codigo` (`codigo`),
  KEY `i_rut` (`rut`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `GASTOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `responsable` VARCHAR(255) NULL,
  `concepto` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `respaldo` TEXT NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `adjuntos` TEXT NULL,
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `DEPOSITOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `banco` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `referencia` VARCHAR(255) NULL,
  `folios` TEXT NULL,
  `cobranzas` TEXT NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `adjuntos` TEXT NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `OPERACIONES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `op` VARCHAR(255) NULL,
  `fn` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  KEY `i_op` (`op`),
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CHEQUES_ESTADO` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `clave` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `obs` TEXT NULL,
  KEY `i_clave` (`clave`),
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `NC_EMITIDAS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `clave` VARCHAR(255) NULL,
  `nc_folio` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_clave` (`clave`),
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SUPER_CREDITOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `tipo` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `total` DECIMAL(18,4) NULL,
  `nota` TEXT NULL,
  `pagadas_n` DECIMAL(18,4) NULL,
  `pagadas_monto` DECIMAL(18,4) NULL,
  `dias_prom` DECIMAL(18,4) NULL,
  `cargado` VARCHAR(255) NULL,
  `cargado_por` VARCHAR(255) NULL,
  `hasta` VARCHAR(255) NULL,
  KEY `i_rut` (`rut`),
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CAJA_CHICA` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `fecha_gasto` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `b20000` DECIMAL(18,4) NULL,
  `b10000` DECIMAL(18,4) NULL,
  `b5000` DECIMAL(18,4) NULL,
  `b2000` DECIMAL(18,4) NULL,
  `b1000` DECIMAL(18,4) NULL,
  `caja` VARCHAR(255) NULL,
  `m500` DECIMAL(18,4) NULL,
  `m100` DECIMAL(18,4) NULL,
  `m50` DECIMAL(18,4) NULL,
  `m10` DECIMAL(18,4) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_fecha_gasto` (`fecha_gasto`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `POZO_MONEDAS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `banco` VARCHAR(255) NULL,
  `operacion` VARCHAR(255) NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `HELADOS_MOV` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `lote` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `codigo` VARCHAR(255) NULL,
  `cantidad` DECIMAL(18,4) NULL,
  `documento` TEXT NULL,
  `obs` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  KEY `i_lote` (`lote`),
  KEY `i_fecha` (`fecha`),
  KEY `i_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `RENDICIONES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `fecha` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `cerrado_por` VARCHAR(255) NULL,
  `cerrado` VARCHAR(255) NULL,
  `archivo_url` TEXT NULL,
  `resumen_json` TEXT NULL,
  KEY `i_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SESIONES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `token` VARCHAR(255) NULL,
  `usuario` VARCHAR(255) NULL,
  `creado` VARCHAR(255) NULL,
  KEY `i_token` (`token`),
  KEY `i_usuario` (`usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `REEMPLAZOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `reemplazo` TEXT NULL,
  `vendedor` VARCHAR(255) NULL,
  `inicio` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ADELANTOS` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  `monto` DECIMAL(18,4) NULL,
  `forma` VARCHAR(255) NULL,
  `banco` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `nota` TEXT NULL,
  `registrado` VARCHAR(255) NULL,
  `resuelto` VARCHAR(255) NULL,
  `pagos` TEXT NULL,
  `cliente` VARCHAR(255) NULL,
  `rut` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`),
  KEY `i_folio_key` (`folio_key`),
  KEY `i_rut` (`rut`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ANULACIONES` (
  `_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `id` VARCHAR(255) NULL,
  `fecha` VARCHAR(255) NULL,
  `vendedor` VARCHAR(255) NULL,
  `tipo` VARCHAR(255) NULL,
  `folio` VARCHAR(255) NULL,
  `folio_key` VARCHAR(255) NULL,
  `cliente` VARCHAR(255) NULL,
  `modo` VARCHAR(255) NULL,
  `lineas` TEXT NULL,
  `monto` DECIMAL(18,4) NULL,
  `motivo` TEXT NULL,
  `reemplazo` TEXT NULL,
  `vuelve` VARCHAR(255) NULL,
  `estado` VARCHAR(255) NULL,
  `nc_folio` VARCHAR(255) NULL,
  `nota` TEXT NULL,
  `registrado_por` VARCHAR(255) NULL,
  `registrado` VARCHAR(255) NULL,
  `resuelto_por` VARCHAR(255) NULL,
  `resuelto` VARCHAR(255) NULL,
  KEY `i_fecha` (`fecha`),
  KEY `i_vendedor` (`vendedor`),
  KEY `i_folio_key` (`folio_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `_intentos` (`clave` VARCHAR(60) PRIMARY KEY, `n` INT, `hasta` BIGINT) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS `_candados` (`nombre` VARCHAR(60) PRIMARY KEY, `hasta` BIGINT) ENGINE=InnoDB;
