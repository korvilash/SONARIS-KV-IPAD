# Imágenes de la pantalla de conexión

1. Copia o arrastra tus fotos directamente a esta carpeta.
2. Desde la terminal del proyecto, ejecuta `npm run gallery:sync`. No hace
   falta editar `manifest.json` a mano.
3. Recarga la demo. Al crear un WGT, el empaquetado sincroniza el manifiesto
   automáticamente.

Se admiten imágenes JPEG, PNG y WebP. La galería muestra tres imágenes
circulares a la vez, las mezcla aleatoriamente y desvanece cada grupo cada tres
segundos, evitando repetirlas hasta recorrer la selección. Usa imágenes que
tengas permiso para incluir en el paquete de la aplicación.
