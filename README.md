# HyggeWick

HyggeWick es una aplicación personal de lectura digital, pensada primero para Android y adaptada a teléfonos y tablets. Reúne una biblioteca privada de PDF, un lector con progreso local y herramientas para guardar partes importantes de cada lectura. La experiencia busca sentirse tranquila y cercana, con una compañera visual en forma de vela.

## Estado del proyecto

La aplicación ya cuenta con los flujos principales de biblioteca, lectura y seguimiento. Los datos se guardan localmente en SQLite y los documentos se copian al almacenamiento privado de la app. La implementación del lector y de la selección de texto nativa está preparada en el workspace, pero varias funciones de Android todavía requieren una build instalada y validación física. El estado detallado y el historial de trabajo están en [`docs/BUILD_5.0_PROGRESS.md`](docs/BUILD_5.0_PROGRESS.md); la evolución previa del lector se conserva en [`docs/BUILD_4.0_PROGRESS.md`](docs/BUILD_4.0_PROGRESS.md).

### Funciones implementadas

- Inicio adaptable con lectura activa (portada ampliada un 20 % en tablet junto al banner), estante de libros recientes, actividad de los últimos siete días, racha máxima, tarjetas de **Metas de lectura** (diaria y anual), recuerdo de lectura y sugerencia de un libro pendiente.
- Importación de PDF o alta manual mediante tarjetas de Datos, Portada y Organización. Desde el formulario se pueden crear categorías y sagas. Las imágenes del catálogo y las personalizadas admiten decoración HyggeWick opcional.
- Vista de **Estantes** por categoría, estado de lectura o selección personalizada. El librero conserva el orden por arrastre, los tres tamaños, los huecos y los adornos. El modo personalizado admite hasta cinco repisas contiguas. El carrusel del editor busca en toda la biblioteca y carga las portadas por tandas. Al eliminar una repisa, sus libros permanecen en la biblioteca.
- Ficha del libro con búsqueda conjunta en Google Books y Open Library, edición de metadatos, recomendaciones, constelación, diario, fragmentos y reseña. Las notas y frases se pueden crear desde la ficha. El encabezado se conserva durante la carga y la ficha guarda temporalmente los datos consultados para agilizar la reapertura.
- Registro manual de lectura con calendario, reloj y cálculo de minutos. En los libros sin PDF, las páginas de las sesiones alimentan el porcentaje si se conoce el total. Con PDF, el lector determina el avance. El diario permite eliminar registros con cinco segundos para deshacer, y Progreso muestra un calendario de intensidad de lectura.
- Lector PDF nativo Android con progreso y restauración de página, controles de navegación, marcadores y copia de texto.
- Selección continua por línea con tiradores en Android y resaltados persistentes con cuatro colores. Los márgenes se aplican al contenedor del visor para mantener alineados los toques y los resaltados.
- Fragmentos guardados desde la selección del PDF, notas y marcadores asociados al libro. Las frases de versiones anteriores se muestran en la colección de fragmentos.
- Actividad de lectura, metas de lectura diaria y anual editables, estadísticas, perfil editable, avatar, racha y calendario semanal.
- Duelos de Guardianes de la biblioteca en pantalla completa, con runas de ataque, escudo de precisión, música y efectos de sonido con silencio configurable (`expo-audio`), y trofeos para los estantes.
- Widget de estantes para la pantalla de inicio de Android, con acceso a la lectura y vista previa en desarrollo.
- Persistencia offline-first mediante SQLite y almacenamiento privado local.
- Navegación adaptable con una medición compartida, barra lateral ilustrada con runas en pantallas anchas y un fundido breve al girar, tema claro/oscuro y componentes de interfaz reutilizables.

### Límites actuales

- El contenido compatible es PDF; EPUB no está implementado.
- El lector PDF y la selección nativa requieren Android y un Development Build; la ruta web informa que el lector está disponible en Android.
- La selección comienza con pulsación larga. El rango se puede ajustar dentro de la misma página arrastrando cualquiera de sus dos tiradores o tocando otra palabra. Los PDF escaneados sin capa de texto no tienen OCR.
- Los tiradores requieren un APK que incluya la actualización nativa. Queda pendiente validar en dispositivo el arrastre, el zoom, la rotación y la alineación de los resaltados.
- La biblioteca y el progreso se guardan en el dispositivo. La app registra tiempo acumulado por libro.

## Tecnologías

- Expo SDK 58, Expo Router y React Native 0.88
- React 19 y TypeScript 6 estricto
- `expo-audio` para música y efectos en duelos
- SQLite (`expo-sqlite`) para catálogo y datos de lectura
- `@kishannareshpal/expo-pdf` con extensión local del bridge y código Kotlin/PDFium para Android
- npm

## Requisitos y ejecución

Se necesita Node.js compatible con Expo SDK 58 y npm. Instala dependencias:

```bash
npm install
```

El `postinstall` ejecuta `scripts/patch-expo-pdf.js`, que extiende el paquete PDF instalado y copia los fuentes nativos locales. Para desarrollo de interfaz:

```bash
npx expo start
```

Para abrir el lector PDF en Android hace falta compilar e instalar un Development Build con los módulos nativos del proyecto; Expo Go por sí solo no incluye esa extensión. El perfil EAS `development` está configurado para APK interno. Consulta el estado de builds enlazado en la documentación antes de iniciar otra compilación.

La interfaz web puede iniciarse con `npm run web`, pero no incluye el lector PDF. `npm run lint` ejecuta Expo lint.

## Documentación

- [Versión de prueba de Android del 27 de diciembre de 2026](docs/PRUEBA_ANDROID_2026-12-27.md) con las reglas del duelo, los cambios de biblioteca y las comprobaciones de la versión.
- [Cambios de interfaz, ficha y rotación](docs/INTERFAZ_Y_ROTACION.md)
- [`docs/BUILD_5.0_PROGRESS.md`](docs/BUILD_5.0_PROGRESS.md): arquitectura de selección PDF, highlights, perfil, QA y pendientes de dispositivo.
- [`docs/BUILD_4.0_PROGRESS.md`](docs/BUILD_4.0_PROGRESS.md): cambios anteriores de navegación y persistencia del lector; su bloqueo de selección quedó resuelto en Build 5.0.
- [`src/features/library/PERSISTENCE.md`](src/features/library/PERSISTENCE.md): esquema, migraciones, archivos locales y reglas de persistencia.

### Ideas pendientes

- **A implementar — OCR por recorte en el lector PDF.** Dibujar un rectángulo ajustable sobre una página escaneada, reconocer únicamente el texto del área seleccionada, corregirlo en una vista previa y guardarlo en **Fragmentos** con un enlace a la página de origen.
  - **Primera versión.** Procesar una sola página por recorte con ML Kit en el dispositivo y guardar las coordenadas normalizadas del área. Integrar el motor de OCR requiere una nueva compilación de Android.
  - **Mejora posterior.** Usar las cajas de texto detectadas para dibujar un resaltado por línea y comprobar su alineación con zoom, márgenes y rotación.

## Git y publicación de cambios

El remoto `origin` debe usar SSH (`git@github.com:cmezap/HyggeWick.git`). Las subidas de cambios se realizan mediante SSH con la clave configurada en el equipo; usa `git push origin master` para publicar la rama principal. No cambies el remoto a HTTPS para subir cambios.

## Builds Android de prueba

- `eas build --platform android --profile hyggewick_devs`: APK `hyggewick_devs` con `expo-dev-client`; necesita Metro para abrir la app y cargar el código durante el desarrollo.
- `eas build --platform android --profile hyggewick_test`: APK instalable `hyggewick_test` con el bundle JavaScript incluido; sirve para probar sin iniciar Metro.

Cada perfil usa un nombre y un `applicationId` Android propios, así ambas variantes se pueden instalar a la vez. La variante se define en `app.config.js` mediante `APP_VARIANT` desde `eas.json`.

Solo `hyggewick_test` tiene EAS Update habilitado. El comando `npm run update:test -- "Descripción del cambio"` publica una actualización de Android en el canal `test` con el entorno `preview`. Si cambia la huella del código nativo, hace falta instalar un APK compatible. Subir cambios a Git y publicar una actualización en Expo son operaciones independientes.

## Catálogos de libros

La aplicación muestra en una sola lista hasta dos resultados de Google Books y dos de Open Library. Para rellenar campos vacíos de una ficha valida el ISBN y el título antes de combinar datos. El total de páginas del catálogo es editable hasta que se verifica el del PDF.

Habilita **Books API** y restringe la clave de Google Cloud a esa API.
Desde la raíz del proyecto, inicia sesión en Cloudflare y despliega el Worker:

```powershell
npx wrangler@4 login
npx wrangler@4 deploy --config worker/wrangler.toml
npx wrangler@4 secret put GOOGLE_API_KEY --config worker/wrangler.toml
```

Pega la clave cuando Wrangler la solicite. Puedes configurar además
`OPEN_LIBRARY_CONTACT` con un correo de contacto para identificar las consultas.
En `.env.local`, sustituye la configuración anterior por la URL que imprimió
Wrangler, sin el sufijo `/books/search`:

```dotenv
EXPO_PUBLIC_BOOK_CATALOG_URL=https://hyggewick-catalog.TU_SUBDOMINIO.workers.dev
```

Recarga Expo Dev y prueba **Agregar libro → Buscar en catálogos**.
Para Test y producción, configura esa misma variable pública en el entorno
correspondiente de EAS. Rota la clave con el mismo comando `secret put`.

### Presupuesto diario y métricas

`GOOGLE_DAILY_LIMIT` se configura en `worker/wrangler.toml`. El valor inicial
es 800 intentos de consulta, incluidos los fallidos. Usa 0 para pausar Google
Books. El contador se comparte entre las ubicaciones del Worker y cambia de día
a medianoche en la zona del Pacífico de Estados Unidos. Al llegar al límite,
las búsquedas siguen usando Open Library.

Vuelve a desplegar el Worker para aplicar la configuración y crear el Durable
Object de SQLite. Para habilitar el acceso a las métricas, agrega un secreto
distinto de la clave de Google:

```powershell
npx wrangler@4 deploy --config worker/wrangler.toml
npx wrangler@4 secret put CATALOG_METRICS_TOKEN --config worker/wrangler.toml
```

Consulta `GET /books/metrics` con el encabezado
`Authorization: Bearer <CATALOG_METRICS_TOKEN>`. El endpoint devuelve los
totales de hasta 30 días y el presupuesto configurado. Google cuenta intentos,
consultas omitidas por presupuesto, éxitos y fallos. Open Library cuenta
operaciones de catálogo atendidas por el Worker, aunque una ficha puede usar
varias solicitudes a Open Library. Las llamadas directas de respaldo desde la
app quedan fuera del contador. Los registros de invocación están deshabilitados
y el contador solo guarda fechas y totales.

### Comprobaciones locales

Ejecuta `npx tsc --noEmit` y `node --test scripts/test-duel.cjs scripts/test-updates.cjs`. Las pruebas incluyen la migración de preferencias de estantes, el máximo de repisas, la eliminación con conservación de libros, las sesiones manuales y el respaldo entre catálogos.
