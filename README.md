# Baseball Franchise Guide

App web (instalable en el móvil) para llevar el seguimiento de el modo franquicia offline de videojuegos de béisbol (Xbox o PlayStation) y ayudar a decidir fichajes, traspasos, free agents y draft.

## Cómo funciona

1. En la pantalla inicial eliges tu equipo (los 30, por liga y división). La app toma sus colores.
2. La **Agenda** es la pantalla principal: pones el día en que está tu partida y ves el partido que toca con un titular que cuenta lo que hay en juego, el resultado real, la serie, los próximos rivales, las fechas clave (draft, All-Star, cierre de traspasos, fin de temporada), tu balance frente a la realidad y la clasificación real de tu división a esa fecha. Puedes apuntar el resultado de cada partido de tu partida.
3. El **Calendario** (botón central o desde la agenda) muestra los 162 partidos por meses con el rival y si es fuera, los hitos (inicio, draft, All-Star, cierre de traspasos, fin, playoffs) y los resultados de tu partida o los reales. Tocando un día apuntas el resultado o marcas que tu partida está en ese día.
4. Las secciones son las mismas y van en el mismo orden que en la app de básquet: Traspasos, Fichajes, Retiradas, la Agenda en el centro, Plantillas, Libres y Draft. La copa de la cabecera abre la clasificación, y el menú ☰ de la izquierda tiene el registro de movimientos, la lectura de fotos, configurar el juego, los datos de la liga, tu equipo, idioma, tamaño de letra, tema y copia de seguridad.

El calendario real de 2026 (2.429 partidos con resultado) está en `src/data/schedule-2026.json`. Se genera con `scripts/build-schedule.mjs` desde la API pública de estadísticas de MLB, mediante el workflow *Build real schedule*.

## Qué más hace

- Varias franquicias, guardadas en el propio dispositivo (localStorage). La cuenta es opcional: solo hace falta para sincronizar.
- **Sincronizar entre dispositivos** (opcional): al entrar con Google desde el menú o la pantalla inicial, tus partidas son las mismas en el móvil, la tablet y el PC. Si una partida cambia en dos dispositivos sin conexión entre medias, la app pregunta cuál conservar. Ver *Configurar la sincronización*.
- Plantilla completa: posición principal y secundarias, nivel (primer equipo a Rookie), OVR, potencial, edad, mano, contrato y ratings del juego.
- **Plantillas**: se abre en tu equipo y puedes pasar a cualquiera de los 30, con el selector, las flechas o la vista **Todos los equipos**. En la primera temporada también enseña las plantillas del inicio y las reales. De cada uno, resumen (media, edad, nómina frente a presupuesto, contratos que acaban), profundidad por posición y **puntos a reforzar** (huecos, posiciones por debajo del nivel del equipo, titulares veteranos, contratos que acaban, prospectos casi listos).
- **Lesionados y titulares** (en Plantillas → Tu liga, con el botón ⋯ de cada jugador, en los 30 equipos): marca un lesionado y elige quién juega en su lugar, pon a un jugador de titular en otra posición o cambia la rotación. Game Day lo aplica a los partidos por jugar; la foto de la alineación de un partido manda sobre estos cambios (`src/starters.ts`).
- **Foto**: lee la plantilla desde una foto de la tele o una captura con OCR (Tesseract) en el propio dispositivo, gratis y sin internet, con el lector de la app de básquet (`src/ocr.ts`) y una segunda lectura para las fotos difíciles: nombre, posición, OVR, edad, potencial, salario y años de contrato, los que muestre la pantalla. Recorte y giro de la imagen, tabla para revisar y corregir, y corrección automática de nombres parecidos a jugadores que ya tienes.
- **Misma estructura que la app de básquet** (NBA 2K Eras Franchise Guide): cabeceras, filtros, tarjetas y textos de cada sección. En PC, bajo la cabecera, «Tu liga frente a la liga real» dice qué parte de los titulares y suplentes reales están en su equipo y qué falta para el 100 % (`src/reality.ts`); en móvil está en Plantillas. Solo en la primera temporada.
- **Asistente** (en Agentes libres y en Traspasos → Asesor): estrategia del equipo (ganar ya, equilibrado, reconstruir); ranking de agentes libres y de objetivos de otros equipos según cuánto mejoran a tus titulares, edad, potencial, contrato y presupuesto; evaluador de traspasos (das / recibes) con veredicto, impacto en el equipo, nómina, edad, huecos y sugerencias para equilibrar; lectura de la oferta de traspaso desde una foto.
- **Asesor de fichajes** (Traspasos → Asesor): qué posiciones reforzar primero comparando tus titulares con los 30 equipos, a quién fichar o pedir en un traspaso, qué ofrecer a cambio según lo que busca el otro equipo, a quién vender y qué contratos renovar. Solo usa los jugadores de tu partida, así que sirve en cualquier temporada. El precio de cada jugador es una estimación de la app (`src/advisor.ts` explica los criterios).
- **Cerrar temporada** (en la Agenda y en Datos y liga): al acabar los playoffs, guarda cómo terminó tu temporada (balance, puesto, playoffs, campeón, MVP y Cy Young de tu liga, MVP de las Series Mundiales, una nota, tus movimientos y las plantillas de los 30 equipos) y pasa a la siguiente: suma un año a cada jugador, descuenta contratos y pregunta por los que acaban. La app rellena lo que ya sabe y se puede corregir después. Desde la segunda temporada desaparece lo que viene de la liga real, y el asesor lleva la cuenta de qué plantillas has leído con fotos esa temporada. Las fechas clave son aproximadas.
- **Temporadas y Franquicia** (pestañas de la Agenda): **Temporadas** pone cada temporada de tu partida al lado de la real (solo la primera la tiene), con lo que hiciste distinto y una ficha con el detalle; **Franquicia** suma el balance, los trofeos y los premios de las temporadas que has cerrado con tu equipo. Los premios reales salen de `scripts/build-playoffs.mjs`.
- **Gemas y modo scout** (en Traspasos → Asesor → Gemas y modo scout): jugadores que el juego valoraba poco al salir y que destacan en la temporada real. Van apareciendo cada dos semanas según el día de tu partida, ordenados por lo que ayudan a tu equipo; también salen marcados en Agentes libres y en «Buscar en otros equipos», y como refuerzo en los puntos débiles de Plantillas. Con el **modo scout** activado, la app avisa de las nuevas. Los datos (`public/data/gems-2026.json`) salen de `scripts/build-gems.mjs`: números reales de la API de MLB y las medias semanales del juego; el script explica los criterios.
- **Estrellas** (dentro de Plantillas y de Game Day): encima de la plantilla de cada equipo salen su **jugador franquicia** y sus mejores jugadores según dónde está cada uno en tu partida. La app propone el jugador franquicia y puedes marcar hasta 3 con la estrella de la lista. Avisa de los traspasos y fichajes reales pendientes que cambian las estrellas de un equipo. Game Day muestra las estrellas de los dos equipos que juegan.
- **Movimientos reales** (secciones Traspasos, Fichajes, Retiradas y Draft): los traspasos, fichajes de agentes libres, waivers, despidos, retiradas y el draft de la temporada 2026, con su fecha, para copiarlos en tu partida. Cada movimiento se marca como hecho (la app cambia de equipo a los jugadores) u omitido, y los que tu plantilla ya refleja salen señalados. La Agenda avisa de los de esos días. Los datos (`public/data/moves-2026.json` y `draft-2026.json`) salen de `scripts/build-moves.mjs` (la API de MLB casi no recoge las retiradas: esa lista sale de Wikipedia, con las que falten añadidas a mano en el script); el workflow *Build real moves* los pone al día cada lunes durante el invierno (de diciembre a marzo) y también se puede lanzar a mano.
- **Rumores** (en Traspasos): titulares de mercado de la liga real de las dos últimas semanas, con sus equipos, enlace a la fuente, filtro de tu equipo, de una liga o división o solo traspasos, marca de los nuevos y aviso cuando un rumor ya es un traspaso real. El workflow *Market rumors* lee cada hora los canales RSS con `scripts/build-rumors.mjs` y publica la lista en la rama `data-rumors`, sin volver a desplegar la app.
- **Tres interfaces**, como la app de básquet: en el **móvil**, cabecera con menú, partida y copa, y barra inferior con la Agenda en el centro y el próximo partido siempre a mano; en la **tablet** vertical, lo mismo con los ajustes en el engranaje y la Agenda a dos columnas; en el **PC** (y tablet en horizontal, desde 1024 px), las secciones pasan a pestañas en la barra superior, el resto del menú al engranaje y la Agenda queda fija en una columna a la derecha.
- **Avisos**, como en la app de básquet: globos rojos en la barra, las pestañas y la copa con lo que tienes pendiente o sin ver; en el móvil, el siguiente movimiento pendiente encima de la barra, con ✓ para marcarlo; y un mensaje con **Deshacer** tras cada decisión. Son avisos dentro de la app: no envía notificaciones al teléfono.
- **Registro de movimientos**: los movimientos reales que marcas y los fichajes, traspasos y cambios de equipo que haces tú, con deshacer y descarga en CSV.
- **Tu equipo**: cambia el equipo que llevas en la partida; tus jugadores se quedan en el anterior y pasas a llevar la plantilla del nuevo.
- **Liga**: dos botones, **Tu partida** y **Liga real** (hasta el día de tu partida), con las mismas pestañas: **Clasificación**, **Resultados**, **Power** y **Playoffs**; al cambiar de lado sigues en la misma pestaña. En la clasificación, el puesto va en verde para los líderes de división y en ámbar para los comodines; Power abre con los 10 primeros y tu equipo. El power ranking de tu partida sale de la media de titulares, rotación y bullpen y del balance de tu clasificación (`savePower` en `src/realLeague.ts`). Resultados va día a día y sigue hacia los partidos por jugar; en tu partida, tu partido va el primero, en amarillo, y los demás detrás. Desde la segunda temporada solo queda tu partida, sin Resultados, porque la app no tiene ese calendario.
- **Playoffs** (pestaña de Liga): el cuadro completo de tu partida, con seis equipos por liga. Los puestos salen de tu clasificación y se pueden corregir; tu serie se apunta partido a partido y las demás por su marcador. En «Liga real», el cuadro real hasta el día de tu partida, con el marcador de cada partido (`src/data/playoffs-2026.json`, de `scripts/build-playoffs.mjs`). El cuadro también se lee de una foto («Leer foto»): antes de aplicarlo se revisan los marcadores y los puestos.
- **Playoffs en la Agenda**: cuando empiezan, la tarjeta del día enseña tu camino ronda a ronda, tu serie partido a partido (con «Previa completa» y «Apuntar partido»), las otras series y, plegado, el cuadro completo. Apuntar un partido desde ahí mueve tu partida a su día.
- **Fuentes y licencias**: de dónde sale cada dato, desde el inicio y los ajustes. Si cambia una fuente de los scripts, actualiza `src/components/Sources.tsx`.
- **Instalar app**: botón en el inicio y en los ajustes (en iPhone explica cómo). Los iconos PNG de `public/` salen de `icon.svg`: si cambia, hay que volver a generarlos.
- **Menú y ajustes**: idioma español o inglés, tamaño de letra, modo claro u oscuro (se recuerdan en el dispositivo) y **Configurar el juego**: ajustes de franquicia, estilo de juego y sliders recomendados para que la simulación se parezca a la temporada real (con sus fuentes). La Agenda lo recuerda antes del día inaugural.
- Importación de plantilla desde CSV o tabla pegada (cabeceras en español o inglés) y copia de seguridad en JSON para pasar los datos entre dispositivos.

## Hoja de ruta

1. ~~Base de la app~~
2. ~~Lectura de fotos de la plantilla~~ (estadísticas, clasificación, calendario, resultados y ofertas de traspaso llegarán con los pasos 3 y 4)
3. ~~Asistente de fichajes y traspasos~~
4. Draft y seguimiento de temporada

## Liga

Viene con los 30 equipos, 2 ligas y 6 divisiones de la temporada 2026, con su nombre en texto y sus colores. Al crear la franquicia eliges tu equipo, y la app toma sus colores. Los nombres se pueden cambiar en Datos y liga.

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5173 (copia antes los ficheros del OCR a public/ocr)
npm run build    # genera dist/, que se puede publicar en cualquier hosting estático
```

Para usarla en el móvil: publica `dist/` en un hosting estático (Netlify, Vercel, Cloudflare Pages…), ábrela en el navegador del móvil y elige "Añadir a pantalla de inicio".

## Aviso

App no oficial creada por aficionados. Sin relación con MLB, la MLBPA, sus equipos ni los creadores de ningún videojuego. Los nombres y colores de los equipos se usan solo como referencia, sin logos ni marcas gráficas.

## Configurar la sincronización

Usa Firebase (acceso con Google y Firestore), igual que la app de básquet, y puede compartir proyecto con ella: las partidas de béisbol van en `users/{uid}/saves/baseball-{id}`. Sin configurar, la app no muestra la opción.

1. En la [consola de Firebase](https://console.firebase.google.com/): proyecto con una app web, acceso con Google activado en Authentication, el dominio de la web (`raulmenendez.github.io`) en los dominios autorizados y una base de datos Firestore con estas reglas:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/saves/{save} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
2. En GitHub, *Settings → Secrets and variables → Actions → Variables*: variable `FIREBASE_CONFIG` con el `firebaseConfig` que da la consola (no es secreto; quién puede leer cada partida lo deciden las reglas).
3. Volver a lanzar el despliegue. En local, la misma configuración va en `VITE_FIREBASE_CONFIG`.
