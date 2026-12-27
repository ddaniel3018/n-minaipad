# Nómina y gastos (versión para iPad, sin internet)

App para llevar el control del personal, la nómina (AFP, SFS, ISR), la regalía pascual y los gastos.
Los datos se guardan solo en el dispositivo (IndexedDB). Haz respaldos desde **Ajustes → Crear respaldo**.

## Instalar en el iPad
1. Abre la dirección de GitHub Pages en **Safari**.
2. Toca **Compartir → Agregar a pantalla de inicio**.
3. Ábrela una vez con internet; después funciona sin conexión.

# Diseño de tijerillas (`tijerilla/`)

App aparte para diseñar tijerillas de acero (angular doble, tubo estructural o perfil W) y sus correas, que soportan una losa: fuerzas, selección de perfiles (AISC 360 LRFD), deflexiones, soldaduras, peso y reacciones. Se abre en `/tijerilla/` y también funciona sin internet.

- `motor.js`: el cálculo, sin interfaz. Pruebas: `node tijerilla/pruebas.js`.
- Es una ayuda de cálculo; el ingeniero responsable revisa y firma.
