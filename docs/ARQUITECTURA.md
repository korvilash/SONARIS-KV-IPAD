# Arquitectura y funciones

## Proyecto original (referencia, sin cambios)

- Cliente Electron para Windows: JavaScript sin framework ni empaquetador; módulos IIFE globales.
- Navidrome mediante la API Subsonic (token `md5(contraseña+sal)`).
- `listen-server/` (Python + SQLite): escuchas, estadísticas, Wrapped, Social y Ritmo. Identifica al
  usuario por el token; el cliente nunca envía la contraseña.
- Letras: LRCLIB → Navidrome → Netease (en Ajustes se puede limitar a la Wi-Fi marcada como de confianza). Navidrome cuenta al 50 % o a los 240 s. Listen guarda el tiempo reproducido desde los 30 s y lo actualiza cada 15 s. Las pistas de más de 20 min no se envían a Listen.

## Esta PWA

El servidor no se duplica: `listen-server` no está en este repositorio. Solo hay que añadir el origen web
a `SONARIS_LISTEN_CORS_ORIGINS`.

| Reutilizado casi igual | Adaptado | Nuevo para iPad |
| --- | --- | --- |
| `lyrics`, `ritmo`, `social`, `wrapped-insights`, `wrapped-admin`, `playlists-view` | `subsonic-api` (sesión por token), `login-storage`, `player`, `app`, `listen`, `listen-view`, `wrapped-stories`, `wrapped-card` (compartir nativo) | `device`, `quality`, `sleep-timer`, `media-session`, `playback-store`, `shell`, `settings-view`, `css/app.css`, `sw.js`, manifiesto |

## Interfaz

Pensada para iPad (≥ 700 px de ancho): barra lateral fija a la izquierda (96 px con iconos en vertical; 236 px con
iconos y texto en horizontal o en iPad grande) con «Más» al pie; mini reproductor flotante; rejillas que se
adaptan al ancho; detalle de álbum, lista o artista con la portada a la izquierda; hojas y diálogos como tarjetas
centradas; Wrapped como tarjeta vertical centrada. El reproductor a pantalla completa, en vertical, es una columna
centrada y, en horizontal (≥ 900 px), se divide: portada a la izquierda y, a la derecha, letra o cola y los controles.
Por debajo de 700 px (Slide Over o Split View estrecho) vuelve a una columna con barra inferior.
El reproductor a pantalla completa se abre siempre con la letra. Cada lista, álbum, artista o sección recuerda
por dónde ibas (`js/scroll-memory.js`, por servidor y usuario); tocar la sección en la que ya estás sube arriba.
Al cambiar de pestaña, cada una conserva lo que tenía abierto (`js/tab-memory.js`); tocarla otra vez vuelve a su lista.
En una playlist propia, «Añadir canciones» y «Ordenar» (`js/playlist-tools.js`). Ordenar reescribe la lista con
`createPlaylist` y su identificador, por POST, y no guarda si la lista cambió mientras tanto.

Gestos conservados: deslizar el mini reproductor para cambiar de canción, hacia abajo para cerrar el
reproductor y desde el borde izquierdo para volver. En «Más»: Social, Ritmo, Estadísticas, Wrapped y Ajustes.

## Solo iPad

`js/device.js` es el primer script. Detecta teléfonos (iPhone, iPod, Android «Mobile», Windows Phone) y, si lo es,
marca `html[data-blocked]`, muestra el aviso `#device-block`, oculta el resto, y `app.js` y `shell.js` no arrancan
(tampoco se registra el service worker). Reconoce el iPad también cuando iPadOS 13+ se identifica como Mac
(`MacIntel` con pantalla táctil). Los ordenadores se permiten para desarrollar.

## Independencia de la versión de iPhone

No comparte nada con `SONARIS-KV-IPHONE`: claves `sonaris-kv.ipad.*` (sesión, calidad, temporizador, cola), caché del
service worker `sonaris-kv-ipad-shell-*` (solo borra las suyas) y nombre de dispositivo «Sonaris KV (iPad)» en Listen.
Pueden convivir en el mismo dominio.

## Reproducción

- Un único `<audio>`, sin Web Audio (iPadOS lo suspende al bloquear).
- Escalera de fuentes con respaldo: original o AAC y, si Safari la rechaza, la siguiente.
- En transcodificaciones sin rangos, avanzar vuelve a pedir el audio con `timeOffset`.
- Reintentos al fallar la red, reanudación si el flujo termina antes de tiempo, precarga con `HEAD` de la
  siguiente transcodificación.
- Cola y posición guardadas por servidor y usuario; tras cerrar la app se restauran en pausa.
- Temporizador con hora límite absoluta guardada, comprobada con los eventos del audio, al volver a la
  app y con un temporizador de apoyo. La pausa no detiene la cuenta.

## Caché

`sw.js` guarda solo la interfaz, siempre intentando la red primero. Nunca guarda audio, carátulas ni
respuestas de Navidrome o Listen.

## Funciones conservadas

Inicio, Descubrir, álbumes, artistas, búsqueda, playlists propias y de la comunidad, favoritos, cola
(reordenar, quitar, saltar), aleatorio y repetición, letras sincronizadas, Social, Ritmo, estadísticas,
registro propio de escuchas, Wrapped y su administración, y ajustes.

## Quitado o cambiado, y por qué

| Elemento | Motivo |
| --- | --- |
| Volumen y silencio (también en Wrapped) | En iPadOS `audio.volume` es de solo lectura; se usan los botones del iPad |
| Atajo de la barra espaciadora | Quitado; no se ha adaptado a teclado físico (Magic Keyboard) |
| Flechas de carrusel | Se desliza con el dedo |
| Botón «Probar MP3» | La escalera de fuentes lo hace automáticamente |
| Sección «Canción actual» | Integrada en el reproductor a pantalla completa |
| Contraseña cifrada recordada | El navegador no ofrece el cifrado del sistema; se sustituye por un token opcional |


## Letras de Netease (opcional)

El navegador no puede buscar en Netease directamente, así que las apps preguntan a
`/sonaris-letras/buscar` en la raíz del servidor de Navidrome, solo cuando ni LRCLIB ni
el archivo tienen letra. En nginx (la zona va en `http`; el resto, en `server`):

```nginx
limit_req_zone $binary_remote_addr zone=letras:1m rate=30r/m;

location = /sonaris-letras/buscar {
    limit_except GET { deny all; }
    limit_req zone=letras burst=10 nodelay;
    resolver 1.1.1.1 8.8.8.8 valid=300s ipv6=off;
    set $netease music.163.com;
    proxy_pass https://$netease/api/search/get$is_args$args;
    proxy_ssl_server_name on;
    proxy_pass_request_headers off;
    proxy_pass_request_body off;
    proxy_set_header Host music.163.com;
    proxy_set_header User-Agent "Sonaris-KV";
    proxy_hide_header Set-Cookie;
    proxy_hide_header Access-Control-Allow-Origin;
    add_header Access-Control-Allow-Origin "*" always;
}
```

Sin esa ruta las apps funcionan igual, sin Netease.
