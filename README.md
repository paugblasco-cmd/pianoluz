# PianoLuz · Aprende piano con luces y notas que caen

App web para aprender piano inspirada en apps como Symphone (barra de luces sobre las teclas) y Artie (notas que caen y modo espera). Funciona en el ordenador y en el móvil, sin instalar nada.

## Cómo abrirla

- **Lo más fácil:** doble clic en `index.html` (Chrome o Edge).
- **Recomendado:** doble clic en `iniciar.bat`. Abre un pequeño servidor local (`http://localhost:8000`) y así la app funciona también sin conexión y se puede instalar como aplicación (icono ⊕ en la barra de direcciones).

## Funciones

**Biblioteca**
- Pestañas *Canciones* y *Mis canciones*, buscador, categorías (Clásica, Infantil, Navidad, Tradicional, Ejercicios), niveles ★1 Novato · ★2 Principiante · ★3 Intermedio y favoritas ♥.
- 21 piezas incluidas (dominio público): Himno de la alegría, Para Elisa, Preludio en Do de Bach, Claro de luna, Gymnopédie n.º 1, Canon en Re, Minueto en Sol, Greensleeves, Noche de paz, Jingle Bells, escalas y acordes…
- **Importar canciones MIDI** (`.mid`): botón *Importar* o arrastrar el archivo. La app reparte las manos por pistas o dividiendo en el Do central.
- Récord y estrellas por canción y **racha de días** 🔥.

**Práctica**
- Notas que caen sobre el teclado, con colores por mano (azul = derecha, naranja = izquierda) y nombre de cada nota (Do Re Mi o C D E).
- **Barra de luces** sobre las teclas: amarillo = nota que se acerca, azul/naranja parpadeando = tócala ahora.
- **Modo espera**: la canción se para hasta que tocas la nota (o acorde) correcta.
- **Modo a ritmo**: la canción sigue su tempo y puntúa aciertos, fallos y racha.
- **Modo escuchar**: reproduce la pieza para que la oigas.
- **Elegir mano**: izquierda, derecha o ambas; la otra mano puede sonar sola como acompañamiento.
- **Modo repetición (A‑B)**: eliges un fragmento y se repite en bucle.
- Velocidad del 25 % al 150 %, metrónomo, saltos de ±5 s, barra de progreso, pantalla completa y pantalla siempre encendida.
- Pantalla de resultados con puntos, precisión, estrellas y consejos.

**Cómo detecta lo que tocas**
- 🎹 **Teclado MIDI** por USB o Bluetooth (lo más preciso). Si tu teclado tiene teclas iluminadas, la app puede encenderlas (Ajustes → Luces).
- 🎤 **Micrófono** para piano acústico: reconoce notas sueltas y acordes sencillos.
- ⌨️ **Teclado del ordenador**: `A W S E D F T G Y H U J K` = Do…Do, `Z`/`X` cambian de octava.
- 👆 **Pantalla táctil** o ratón sobre el teclado dibujado (multitáctil).

**Atajos**: `Espacio` reproducir/pausa · `←` `→` ±5 s · `↑` `↓` velocidad · `Inicio` reiniciar · `Esc` volver.

## Sonido

Usa un piano de cola real muestreado (Salamander Grand Piano) que se descarga la primera vez. Sin conexión usa un piano sintetizado.

## Estructura

```
index.html          interfaz
css/style.css       estilos
js/util.js          utilidades (nombres de notas, almacenamiento)
js/midi.js          lector de archivos MIDI
js/songs.js         repertorio incluido (notación compacta)
js/audio.js         motor de sonido (muestras + sintetizador)
js/input.js         MIDI, micrófono (detección de notas), teclado y pantalla
js/player.js        motor de práctica y dibujo (notas, barra LED, teclado)
js/app.js           biblioteca, ajustes, resultados
sw.js               funcionamiento sin conexión
```

### Añadir canciones al repertorio

En `js/songs.js`, cada canción tiene una línea por mano con la notación `NOTA:duración` (en pulsos), `r` para silencios, `+` para acordes y `|` para separar compases:

```js
{ id: 'mi-cancion', title: 'Mi canción', composer: 'Autor', level: 1, cat: 'Infantil', bpm: 100,
  rh: 'C4:1 D4 E4 F4 | G4:2 G4:2',
  lh: 'C3:4 | G2:4' },
```
