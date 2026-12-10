# Interfaz, ficha del libro y rotación

## Inicio y ficha

- Inicio integra el borde curvo del hero con ondas violetas y luces mágicas. El estante de libros recientes admite botones y desplazamiento táctil. Las tarjetas inferiores comparten el ancho en horizontal y se apilan en vertical.
- La ficha conserva el fondo oscuro y las portadas. El recorrido aparece junto a la portada cuando hay ancho suficiente. La constelación representa hasta 14 fechas con páginas de primera visita y permite consultar cada punto.
- Fragmentos reúne los pasajes guardados desde el PDF y las frases anteriores. La ficha permite volver a la página de origen. Las notas y los marcadores siguen disponibles en Recuerdos.
- La calificación y la reseña se guardan localmente por libro. El [esquema de persistencia](../src/features/library/PERSISTENCE.md) describe cómo se conservan los datos existentes.

## Adaptación al girar

`src/components/app-viewport.tsx` reúne el tamaño de ventana, la escala de texto y los márgenes seguros. Publica las medidas después de 48 ms sin cambios para que la navegación y las pantallas calculen sus puntos de corte con el mismo ancho. El ancho disponible para las pestañas descuenta la barra lateral cuando está visible.

Los cambios de orientación o de navegación tienen un fundido de 140 ms con Reanimated y respetan la preferencia de movimiento reducido. La configuración de lectura aplica el fundido a su propio cambio de distribución. La rotación conserva la instancia del PDF y deja que el visor nativo ajuste la posición.

## Instalación y comprobaciones

Los cambios de interfaz, rotación y SQLite se cargan desde Metro en el Development Build existente. El icono adaptativo y el splash nativo definidos en `app.json` se verán en una futura compilación del APK. La pantalla de carga en JavaScript usa la ilustración de HyggeWick mientras se preparan las fuentes.

Se verificaron TypeScript, `git diff --check`, la exportación local del bundle Android y el guardado de reseñas con una fila SQLite preexistente. Queda pendiente girar la tablet en ambas direcciones en Inicio, Biblioteca y el lector, y confirmar la posición dentro de una página con zoom.
