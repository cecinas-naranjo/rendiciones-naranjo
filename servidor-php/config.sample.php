<?php
// Copiar este archivo como config.php y completar. config.php NO se sube a GitHub ni se comparte.
return [
    'db_host'    => 'localhost',
    'db_nombre'  => 'lstcl_naranjo',
    'db_usuario' => 'lstcl_app',
    'db_clave'   => 'PON-AQUI-LA-CLAVE-DE-LA-BASE',

    // Direcciones desde donde se abre la app (la de GitHub Pages). Vacío = cualquiera (no recomendado).
    'origenes_permitidos' => ['https://TU-USUARIO.github.io'],

    'zona_horaria' => 'America/Santiago',
    'depurar' => false,                 // true: muestra el detalle de los errores internos (solo para pruebas)

    // Migración desde la planilla (importar.php). Dejar en false cuando termine la carga.
    'migracion_activa' => false,
    'migracion_clave'  => 'INVENTA-UNA-CLAVE-LARGA-SOLO-PARA-LA-MIGRACION',
];
