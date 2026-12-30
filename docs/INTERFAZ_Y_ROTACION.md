# Interfaz, ficha del libro y rotación

## Inicio y ficha

- Inicio integra el borde curvo del hero con ondas violetas y luces mágicas al 70 % de opacidad. En tablet (`!phone && width >= 600`), la portada del libro en lectura junto al banner aumenta un 20 % (`106` dp y `130` dp en diseño ancho), mientras que en teléfono conserva su tamaño original. El estante de libros recientes admite botones y desplazamiento táctil. **Ver biblioteca** y **Ver progreso** usan un fondo blanco cálido. La portada de **Tu próxima lectura** conserva las proporciones de las portadas del estante, con margen superior e inferior.
- La tarjeta **Metas de lectura** (visible en Inicio y Progreso) muestra la meta diaria con `streak-best-candle.png` y la meta anual con `goal-annual-books.png` (`44×48` dp), junto al botón **Ajustar** estilizado como insignia (`#1B1233`, borde `#E7B457`, texto `#FFE2A2` a `11` px), igual al indicador semanal de racha. Su modal de edición (`ReadingGoalsEditor`) permite alternar la meta diaria entre minutos o páginas y fijar la meta anual de libros.
- La ficha elige entre tres banners al abrirse y funde la ilustración con el fondo oscuro. **Tu recorrido** incluye una brújula dorada, el progreso y un botón para continuar en la página guardada. En tablet, la constelación y el diario se muestran lado a lado cuando hay espacio.
- El diario vacío muestra a HyggeWick con una pluma mágica. Fragmentos reúne los pasajes del PDF y las frases anteriores. Cuando está vacío, invita a leer y guardar frases, notas y marcadores. Los pasajes con página guardada enlazan al lector.
- **Tu reseña** muestra la calificación en un bloque compacto y permite desplegar el editor. Las estrellas usan glifos tipográficos (`★`/`☆`) y, al guardar, se muestra una confirmación de texto. En **Resumen**, el libro permite asignar una **Categoría** y cambiar manualmente el **Estado de lectura** (`Pendiente`, `Leyendo`, `Terminado`) sin perder la página ni el porcentaje guardados. El [esquema de persistencia](../src/features/library/PERSISTENCE.md) describe los datos locales.

## Biblioteca, estantes y categorías

- La vista de **Biblioteca** incorpora un selector persistido entre **Cuadrícula** y **Estantes**, filtro por **Categoría** (con creación y asignación desde el panel inferior) y un fondo ilustrado con nubes suaves. En **Cuadrícula**, cada tarjeta ofrece acciones directas para favorito, estado de lectura, categoría y opciones del libro.
- Para evitar parpadeos al entrar por primera vez o alternar entre cuadrícula, estantes y categorías, Biblioteca usa un único `FlatList` persistente (agrupando las tarjetas por filas en cuadrícula), memoiza el arte del banner, precarga desde `_layout.tsx` las ilustraciones (`Hero_Biblioteca.png`, `library-clouds.png`, `favorite-flame.png`) y las preferencias de vista, y renderiza los iconos superiores con `StableSymbol` una vez cargada la fuente `MaterialSymbols_400Regular`.
- La vista de **Estantes** agrupa la colección por **Categoría** o **Estado de lectura** dentro de un librero oscuro con cornisa, postes de nogal y tapices rotativos. Los libros se muestran de lomo (con tres acabados), de portada o apilados hasta cuatro por columna.
- Al mantener pulsado un estante, libro o adorno se accede a la edición del estante: reordenamiento por arrastre con desplazamiento horizontal automático en los bordes, subsecciones (`Apilados`, `De lomo`, `Portada`) y guardado por estante.
- **Juntar tomos** agrupa libros de una saga ordenados por número o numeral romano con su portada destacada y pila lateral. **Decorar** permite añadir adornos y compañeros mágicos por estante —con emisores de luz y reflejos animados sobre los libros cercanos— y activar la enredadera de campanillas azules en los postes del librero.
- En pantallas anchas, la barra lateral (`sidebar`) integra un tapiz de runas difuminado con degradado en su parte superior.

## Constelación de lectura

El eje izquierdo muestra las páginas visitadas por primera vez y el derecho el tiempo activo diario. Todas las sesiones de una fecha suman una sola estrella celeste. Al tocar una fecha se muestran sus totales. El gráfico incluye hasta 14 fechas con actividad y conserva el historial de páginas anterior al registro de sesiones.

La animación empieza cuando el gráfico entra en el área visible. Las estrellas aparecen cronológicamente con un destello y las líneas avanzan entre fechas. La preferencia de movimiento reducido muestra el gráfico directamente.

## Metadatos de Open Library

En **Editar libro → Buscar metadatos** se puede consultar por ISBN-10, ISBN-13, título, autor o una combinación de título y autor. Se elige un resultado y se revisa su vista previa. **Aplicar al formulario** permite editar los campos y elegir si se usa la portada. **Guardar cambios** conserva los metadatos y, si se eligió una portada, guarda una copia local.

El editor carga los datos del libro identificado en la ruta. **Volver** y **Guardar cambios** llevan al resumen de ese libro. **Más del mismo autor** enlaza a ediciones en el idioma guardado en la ficha. Con el campo vacío, busca en español. Las consultas a Open Library requieren conexión y el lector y los metadatos guardados siguen disponibles localmente.

## Adaptación al girar

`src/components/app-viewport.tsx` reúne el tamaño de ventana, la escala de texto y los márgenes seguros. Publica las medidas después de 48 ms sin cambios para que la navegación y las pantallas calculen sus puntos de corte con el mismo ancho. El ancho disponible para las pestañas descuenta la barra lateral cuando está visible.

Los cambios de orientación o de navegación tienen un fundido de 140 ms con Reanimated y respetan la preferencia de movimiento reducido. La configuración de lectura aplica el fundido a su propio cambio de distribución. La rotación conserva la instancia del PDF y deja que el visor nativo ajuste la posición.

## Audio de duelos y estados de carga

- Los duelos incorporan música en bucle y efectos de sonido mediante `expo-audio` (`src/features/duel/duel-audio.ts`, `src/features/duel/sound-events.ts`), con botón para silenciar en `DuelSession`.
- Biblioteca, Ficha del libro, Progreso y Perfil sustituyen los indicadores simples por esqueletos de carga animados (`src/components/ui/skeleton.tsx`, `skeleton-shine*`) y comparten el refresco de foco con `useReadingRefresh`.

## Instalación y comprobaciones

Los cambios de interfaz, rotación y SQLite se cargan desde Metro en el Development Build existente. El icono adaptativo y el splash nativo definidos en `app.json` se verán en una futura compilación del APK (al igual que la configuración nativa del plugin `expo-audio`). La pantalla de carga en JavaScript usa la ilustración de HyggeWick mientras se preparan las fuentes.

Se verificaron TypeScript (`npx tsc --noEmit --pretty false`), `git diff --check`, `node --test scripts/test-duel.cjs scripts/test-updates.cjs` (17 pruebas aprobadas), la exportación local de Android, el guardado de reseñas y las migraciones sobre una fila SQLite preexistente. Las pruebas con respuestas simuladas cubrieron la selección de resultados de Open Library y el filtro por idioma. Queda pendiente comprobar en dispositivo el giro del lector, el inicio de la animación al desplazarse, el flujo de búsqueda y guardado de metadatos, y los gestos, iluminación y edición de la vista de estantes.
