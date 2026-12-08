# Pruebas

Entorno usado (diciembre de 2026): `node --test`; WebKit de Playwright en Windows con agente de usuario de iPad
(820 × 1180 y 1180 × 820); Navidrome **simulado** (`tools/mock-server.js`); Sonaris Listen original en local.
**Sin iPad físico y sin Navidrome real.** El WebKit de Windows no es Safari de iPadOS y no reproduce FLAC.

| # | Prueba | Comprobado en simulación | Pendiente en iPad real |
| --- | --- | --- | --- |
| 1 | Instalación PWA | Manifiesto, iconos y archivos (automática) | Añadir a inicio, icono, splash, áreas seguras |
| 2 | Inicio de sesión | Sí, y restauración tras recargar | Dentro de la app instalada |
| 3 | Conexión con Navidrome | Solo simulado | Servidor real, HTTPS y CORS |
| 4 | FLAC en Wi-Fi | Se pide el original (`format=raw`) | Que suene y se pueda avanzar |
| 5 | AAC con datos móviles | Se pide AAC y suena | AAC transcodificado real en Safari, duración y avance |
| 6 | Cambio de red a mitad de canción | Lógica de redes y cambio manual (automática) | Pasar de Wi-Fi a datos y volver |
| 7 | Pantalla bloqueada | No | Varias canciones seguidas con la pantalla apagada |
| 8 | Usando otra app | No | Igual, y una llamada o auriculares desconectados |
| 9 | Controles de iPadOS | Se publica la metadata | Carátula, play/pausa, anterior/siguiente, avance |
| 10 | Temporizador | Sí: plazo, cancelar, fin de canción (automática y navegador) | 15 min reales |
| 11 | Temporizador bloqueado | Solo la lógica con temporizadores suspendidos | Imprescindible |
| 12 | Cola | Sí | Gestos y comodidad táctil |
| 13 | Letras sincronizadas | Carga y sincronización (automática y navegador) | Desplazamiento en pantalla |
| 14 | Social y Ritmo | Sí, dos usuarios: amistad y sala sincronizada | Ritmo con el iPad bloqueado |
| 15 | Escuchas y Wrapped | Escucha registrada; desbloqueo e historias (sin datos del año); lógica con datos (automática) | Audio de las historias y compartir tarjeta |
| 16 | Solo iPad | Un iPhone o móvil muestra el aviso y no arranca (automática y navegador); iPad con iPadOS 13+ que se identifica como Mac (automática) | Abrir en un iPad con «sitio de escritorio» activado |

También quedan por probar los gestos de deslizar y la actualización de la app instalada.

## Pendiente en iPad: «The operation was aborted», temporizador y Ritmo
Corregido y probado solo con `node --test` (audio simulado). En el iPad instalado hay que comprobar:

- Un Opus de más de una hora con temporizador: reanudar al cabo de un rato, sin error y desde el mismo punto.
- Temporizador que vence sin red (reconectando) y durante las historias del Wrapped.
- Ritmo como invitado: el temporizador (también «al terminar la canción») deja activo el botón de reproducir.
- Ritmo como invitado: quitar los auriculares o recibir una llamada no vuelve a sonar solo.
- Ritmo como invitado en AAC con red lenta: entrar a mitad de canción sin cargas repetidas.

## Cómo probar en tu iPad
Instala la app (prueba vertical, horizontal, Split View y Slide Over), reproduce un álbum FLAC, bloquea el iPad y deja pasar tres canciones; cambia a AAC y
repite; activa el temporizador de 15 minutos con la pantalla apagada; desactiva el Wi-Fi a mitad de una
canción. Anota la versión de iPadOS en cada fallo.

## Compartir fragmento de letra
En WebKit emulando iPad Pro 11 (vertical y horizontal), con Navidrome y letra simulados: menú, selección, los estilos y formatos,
caracteres especiales, letra sin sincronizar o ausente y que la música siga. El menú de compartir se
sustituyó por un doble. Por probar en el iPad: que se abra el menú real, compartir en Instagram y
WhatsApp, «Guardar imagen» y que la portada del servidor real salga en la tarjeta.
