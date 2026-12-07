# Límites de iPadOS y de las PWA

Lo marcado como «informes» procede de desarrolladores (en iPadOS/iPadOS en general) y no se ha comprobado aquí en un iPad.

## Tipo de conexión
Safari no implementa la [API de información de red](https://caniuse.com/netinfo): **no se puede saber si
hay Wi-Fi o datos móviles**.

- Alternativa: redes de confianza por IP pública (IPv4 completa, prefijo /64 en IPv6).
- Si no se puede identificar la red, se usa AAC.
- Si tu operador cambia la IP de casa, habrá que volver a marcar la red.
- Nunca marques una red mientras usas datos móviles. Con CGNAT, varias conexiones pueden compartir IP.
- La URL de comprobación debe permitir CORS; no está verificado que `/cdn-cgi/trace` lo permita en tu dominio.
- El cambio se aplica en la canción siguiente, para no cortar la actual. Un cambio hecho a mano se aplica
  al momento, desde la misma posición.
- Con la pantalla bloqueada, iPadOS puede no ejecutar la comprobación a tiempo.

## Segundo plano y pantalla bloqueada
Depende de iPadOS y no se puede garantizar. Hay informes de:

- [problemas de audio en apps web instaladas](https://bugs.webkit.org/show_bug.cgi?id=198277);
- controles de pantalla bloqueada que dejan de responder tras detenerse el audio (WebKit 261858);
- una regresión en iPadOS 26 donde `play()` no produce sonido en una PWA (WebKit 295518);
- al terminar una canción en segundo plano, la siguiente no arranca y los controles no responden
  ([WebKit 261858](https://bugs.webkit.org/show_bug.cgi?id=261858), abierto);
- tras unos 30 s en pausa, el botón de reproducir de la pantalla bloqueada deja de funcionar
  ([foro de Apple](https://developer.apple.com/forums/thread/762582), sin respuesta);
- botones anterior/siguiente que vuelven a ±10 s
  ([ejemplo](https://github.com/jeffvli/feishin/issues/2769)); la app vuelve a registrar los controles.

Medidas: un solo `<audio>`, cambio de canción dentro del evento `ended`, y en la app instalada y oculta
un relevo antes del final (**recorta ese final**:
hasta 0,6 s en el original y alrededor de 1,5 s en AAC). Tras una llamada u otra interrupción puede
hacer falta tocar reproducir. Si iPadOS cierra la app, la cola vuelve en pausa.

## Temporizador de apagado
Mientras suena música, los eventos del audio permiten comprobar la hora límite. Si iPadOS suspende la
página, el temporizador **no puede actuar en ese instante**: se aplica al volver a ejecutarse. En pausa y
bloqueado no hay nada que detener. No hay fundido final porque el volumen no se puede cambiar.

## Transcodificación
Una transcodificación nueva de Navidrome no admite rangos
([documentación](https://www.navidrome.org/docs/developers/subsonic-api/),
[discusión](https://github.com/navidrome/navidrome/issues/2194)). **No está verificado cómo se comporta
Safari con AAC enviado así**: es la prueba pendiente más importante.

## Tipo de dispositivo
La app se niega a arrancar en teléfonos según el `userAgent`; es una barrera de cortesía, no de seguridad.
Un iPad con «Solicitar sitio web de escritorio» se identifica como Mac: se reconoce por su pantalla táctil.

## Instalación y almacenamiento
Sin aviso automático de instalación; hay que usar «Añadir a pantalla de inicio». iPadOS puede borrar el
almacenamiento. No hay descargas para escuchar sin conexión.

## Lo que necesitaría una app nativa
Detectar Wi-Fi o datos móviles, garantizar el temporizador y el audio en segundo plano, reproducción sin
huecos fiable, reanudar sola tras interrupciones, descargas sin conexión y control del volumen.
