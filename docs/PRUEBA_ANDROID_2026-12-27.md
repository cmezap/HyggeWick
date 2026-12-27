# Prueba de Android del 27 de diciembre de 2026

Expo aceptó la [solicitud del APK de prueba](https://expo.dev/accounts/erickbaladi/projects/HyggeWick/builds/46d8fcdc-29d3-4646-bcdb-0a8524a3d658) para el perfil `hyggewick_test` y el paquete `com.hyggewick.app.test`. El último estado consultado fue `IN_PROGRESS`. Esta nota describe el código enviado antes de crear los commits y deja pendiente la validación del APK en el dispositivo.

## Guardianes de la biblioteca

Desde **Progreso**, el botón de juego abre la pantalla `/duel`. La animación de inicio acompaña la carga del escenario, los personajes, los proyectiles y los controles. La ilustración de cada guardián cubre la pantalla. La **×** y el botón Atrás de Android vuelven a Progreso.

Cada desafío dura **3 segundos**. Para atacar, calca la runa de un solo trazo desde cualquiera de las dos estrellas. Para defenderte, toca la escena cuando el marcador pase por el centro. El globo animado indica el resultado.

| Hechizo | Fallo | Acierto normal | Acierto perfecto |
| --- | --- | --- | --- |
| Llama | 0 de daño | 12 de daño | 18 de daño |
| Destello | 0 de daño | 24 de daño | 36 de daño |
| Escudo | Recibes todo el daño | Bloqueas la mitad | Bloqueas todo y cargas Destello |

Destello consume la carga incluso si falla. Llama y Destello se cargan al entrar y viajan desde el libro por encima de los personajes. La estrella de Destello se expande al impactar. La secuencia animada del turno pasa de 1,65 a 2,05 segundos. Con movimiento reducido se muestra el resultado sin animar el vuelo.

### Partida y reinicio provisional

- Abrir un capítulo cuesta 5 chispas. Continuar una partida o reintentar tras una derrota es gratis. Cada turno se guarda en SQLite antes de mostrar la animación.
- **Reiniciar progreso del juego** pide confirmación. Vuelve al primer capítulo, descarta el combate, restituye las chispas gastadas y vuelve a bloquear los premios. Conserva los adornos colocados, el historial de lectura y la racha.
- El saldo provisional de 500 chispas se suma al crédito de lectura al mostrar la aventura. Para retirar tanto el saldo como el botón, cambia `testSparks` a `0` en [game.ts](../src/features/duel/game.ts). Este ajuste es común a las variantes de la app.

### Si el duelo tarda en abrir en desarrollo

Durante una sesión con Metro apareció «No se pudo cargar el duelo completo». El duelo volvió a abrir al salir y volver a entrar. El incidente se resolvió sin modificar el código. Si se repite, comprueba la conexión con Metro y usa **Recargar partida**. No hace falta reiniciar el progreso. El APK de prueba incluye el código de la app y puede abrirse sin Metro.

## Inicio, biblioteca y widget

- Inicio reúne la lectura activa, los recuerdos y las sugerencias con accesos para retomar la página o importar un PDF. La racha muestra los minutos de lectura acumulados desde el lunes.
- La ficha del libro permite filtrar recuerdos mediante los contadores. En Android vertical, la cuadrícula de la biblioteca muestra al menos tres columnas. También se ajustaron las portadas y la navegación para pantallas estrechas.
- En **Biblioteca → Estantes → Widget** se puede elegir un estante para la pantalla de inicio de Android. El widget conserva el orden, las pilas y los adornos al dividir el contenido en páginas. Android carga las filas que solicita el lanzador. La vista previa dentro de la app está disponible en desarrollo.
- Se retiraron ilustraciones antiguas y cuatro adornos del catálogo general. El icono adaptable de Android usa la ilustración principal con un margen del 16 %.

## Comprobaciones

Desde la raíz del repositorio, con Node.js compatible con `node:sqlite`, ejecuta las pruebas locales y la revisión de tipos.

```sh
node --test scripts/test-duel.cjs scripts/test-updates.cjs
node node_modules/typescript/bin/tsc --noEmit --pretty false
```

Pasaron las 13 pruebas y TypeScript. Las pruebas simulan las trayectorias en siete tamaños de pantalla y comprueban la duración a 30 y 60 fps. También cubren la puntuación, el reinicio, la persistencia, los estantes y la configuración de EAS Update sin publicar nada.

**Comprobación en el dispositivo**

1. Abrir el APK sin Metro, entrar a un duelo, salir con la × y continuar sin gastar otras 5 chispas.
2. Probar Llama y cargar Destello con un bloqueo central frente a la polilla, el fantasma y el dragón. Comprobar el vuelo desde el libro, el impacto y el globo de resultado.
3. En una partida de prueba, cancelar el reinicio y comprobar que se conserva el turno. Después, confirmar el reinicio y revisar la racha y los adornos colocados.
4. Añadir un estante con varias páginas al inicio de Android y comprobar el orden, la navegación y el acceso al libro.
