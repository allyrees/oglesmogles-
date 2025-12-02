# oglesmogles-: Oglesmogles Snake

A small responsive Snake game built with HTML Canvas, smooth animations, and WebAudio effects.

Files added:
- `index.html` — game UI and canvas
- `styles.css` — responsive layout and styling
- `script.js` — game logic, rendering, controls, and sound

How to play
- Open `index.html` in a browser (or serve the folder with a static server).
- Press Start, then use Arrow keys or WASD to control the snake. On mobile, swipe.
- Eat food (emojis) to grow. Avoid walls and colliding with yourself.

Features
- Smooth movement using interpolation between logical ticks.
- Responsive canvas that adjusts to different screen sizes.
- Visual variety using multiple food emojis and a color gradient body.
- Two distinct WebAudio effects: eating (ping) and collision (crash).
- Sound toggle and restart controls.

Additional features
- Mute/Unmute button and a sound checkbox (preference saved in `localStorage`).
- Restart button to reset the game immediately.
- Game difficulty increases gradually: the snake speed increases every few points.

Development notes
- The game uses requestAnimationFrame for rendering and a fixed tick interval (`tickMs`) for logical movement, producing smooth interpolation.
- Sound is generated via the WebAudio API; the browser may require a user gesture to allow sound.

Want changes?
- Tell me if you want sprites instead of emojis, more levels, wrap-around behavior, or mobile on-screen controls.
