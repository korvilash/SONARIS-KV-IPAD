# Normas del proyecto

- PWA solo para iPad (Safari, iPadOS). No funciona en iPhone: js/device.js lo bloquea. Interfaz y documentación en español.
- JavaScript sin framework ni dependencias (`var`, funciones, promesas); el orden de los scripts importa.
- Los repositorios SONARIS-KV y SONARIS-KV-IPHONE son de referencia: no se modifican desde aquí. Este proyecto es independiente: no comparte código, cachés ni claves de almacenamiento con el de iPhone (`sonaris-kv.ipad.*`, caché `sonaris-kv-ipad-*`).
- La contraseña nunca se guarda ni se envía a Listen o a servicios de letras.
- Repositorio público: sin claves, tokens, direcciones privadas ni bases de datos.
- El service worker nunca cachea audio ni respuestas de API.
- No presentar como verificado en iPad lo que solo se ha simulado.
- Antes de entregar: `node --test`. Al cambiar `js/` o `css/`, subir `?v=` y `CACHE`.
