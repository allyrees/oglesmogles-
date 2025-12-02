// Oglesmogles Snake — script.js
// Smooth movement + interpolation, responsive canvas, WebAudio effects
// Clean, commented, and responsive single-page implementation.

// ---- DOM references ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const highEl = document.getElementById('highScore');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const startBtn = document.getElementById('startBtn');
const restartBtn = document.getElementById('restartBtn');
const playAgainBtn = document.getElementById('playAgainBtn');
const soundToggle = document.getElementById('soundToggle');
const muteBtn = document.getElementById('muteBtn');

// Game configuration
let tiles = 20; // target grid dimension (square)
let tileSize = 32; // px, adjusted by resize
let tickMs = 110; // time between logical moves (lower = faster)

let lastTick = 0;
let accumulator = 0;

let state = 'idle'; // 'idle', 'playing', 'gameover'

let snake = [];
let prevSnake = [];
let dir = {x:1,y:0};
let nextDir = {...dir};
let food = null;
let score = 0;
let bombs = [];
let explosion = null; // {x,y,start,duration}
let highScore = parseInt(localStorage.getItem('og-snake-high') || '0', 10) || 0;

const foodVariants = ['🍎','🍒','🍋','🥝','🍇'];
const bombEmoji = '💣';

// Audio using WebAudio
let audioCtx = null;
// Lazily create/resume WebAudio context. Some browsers require a user gesture.
function ensureAudio(){
  if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state === 'suspended') audioCtx.resume().catch(()=>{});
}

// --- Initialization ---
resizeCanvas();
resetGame();
overlay.style.display = 'flex';
updateMuteUI();
requestAnimationFrame(loop);

// Play an eating sound (short ping)
function playEat(){
  if(!soundToggle.checked) return;
  ensureAudio();
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type='square';
  o.frequency.setValueAtTime(880,t);
  g.gain.setValueAtTime(0.001,t);
  g.gain.exponentialRampToValueAtTime(0.15,t+0.02);
  g.gain.exponentialRampToValueAtTime(0.001,t+0.2);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(); o.stop(t+0.22);
}

// Play crash sound (descending sawtooth)
function playCrash(){
  if(!soundToggle.checked) return;
  ensureAudio();
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type='sawtooth';
  o.frequency.setValueAtTime(220,t);
  o.frequency.exponentialRampToValueAtTime(60,t+0.35);
  g.gain.setValueAtTime(0.18,t);
  g.gain.exponentialRampToValueAtTime(0.001,t+0.5);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(); o.stop(t+0.5);
}

// Small score ping used on every fruit
function playScorePing(){
  if(!soundToggle.checked) return;
  ensureAudio();
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type='sine';
  o.frequency.setValueAtTime(1000,t);
  o.frequency.exponentialRampToValueAtTime(1400,t+0.06);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(0.12,t+0.01);
  g.gain.exponentialRampToValueAtTime(0.0001,t+0.18);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(); o.stop(t+0.22);
}

// Responsive canvas sizing
function resizeCanvas(){
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Math.min(720, Math.min(window.innerWidth*0.94, window.innerHeight*0.7));
  // adjust tiles based on size for responsiveness
  if(size < 380) tiles = 14; else if(size < 540) tiles = 18; else tiles = 20;
  tileSize = Math.floor(size / tiles);
  canvas.width = tileSize * tiles * dpr;
  canvas.height = tileSize * tiles * dpr;
  canvas.style.width = (tileSize * tiles) + 'px';
  canvas.style.height = (tileSize * tiles) + 'px';
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

window.addEventListener('resize', resizeCanvas);

// Utilities
function randInt(a,b){ return Math.floor(Math.random()*(b-a+1))+a; }
function posEq(a,b){ return a && b && a.x===b.x && a.y===b.y }

function spawnFood(){
  const available = [];
  for(let x=0;x<tiles;x++) for(let y=0;y<tiles;y++){
    const occupied = snake.some(s=>s.x===x && s.y===y);
    if(!occupied) available.push({x,y});
  }
  if(available.length===0) return null;
  const pick = available[randInt(0,available.length-1)];
  pick.emoji = foodVariants[randInt(0,foodVariants.length-1)];
  return pick;
}

function resetGame(){
  snake = [];
  prevSnake = [];
  const startLen = 4;
  const sx = Math.floor(tiles/2);
  const sy = Math.floor(tiles/2);
  for(let i=0;i<startLen;i++) snake.push({x:sx-i,y:sy});
  prevSnake = snake.map(p=>({x:p.x,y:p.y}));
  dir = {x:1,y:0}; nextDir = {...dir};
  food = spawnFood();
  bombs = [];
  explosion = null;
  score = 0; scoreEl.textContent = score;
  if(highEl) highEl.textContent = highScore;
  lastTick = performance.now(); accumulator = 0;
}

function spawnBomb(){
  const available = [];
  for(let x=0;x<tiles;x++) for(let y=0;y<tiles;y++){
    const occupied = snake.some(s=>s.x===x && s.y===y) || (food && food.x===x && food.y===y) || bombs.some(b=>b.x===x&&b.y===y);
    if(!occupied) available.push({x,y});
  }
  if(available.length===0) return null;
  const pick = available[randInt(0,available.length-1)];
  pick.emoji = bombEmoji;
  return pick;
}

function playExplosion(){
  if(!soundToggle.checked) return;
  ensureAudio();
  const t = audioCtx.currentTime;
  // low rumble
  const o1 = audioCtx.createOscillator();
  const g1 = audioCtx.createGain();
  o1.type = 'sawtooth'; o1.frequency.setValueAtTime(160,t); o1.frequency.exponentialRampToValueAtTime(40,t+0.45);
  g1.gain.setValueAtTime(0.18,t); g1.gain.exponentialRampToValueAtTime(0.001,t+0.6);
  o1.connect(g1); g1.connect(audioCtx.destination);
  o1.start(); o1.stop(t+0.6);
  // high crack
  const o2 = audioCtx.createOscillator();
  const g2 = audioCtx.createGain();
  o2.type = 'square'; o2.frequency.setValueAtTime(1200,t+0.02); o2.frequency.exponentialRampToValueAtTime(300,t+0.18);
  g2.gain.setValueAtTime(0.0001,t+0.01); g2.gain.exponentialRampToValueAtTime(0.16,t+0.02); g2.gain.exponentialRampToValueAtTime(0.0001,t+0.18);
  o2.connect(g2); g2.connect(audioCtx.destination);
  o2.start(); o2.stop(t+0.22);
}

function tick(){
  // apply queued direction (prevent reversing)
  if(nextDir.x === -dir.x && nextDir.y === -dir.y) {
    // ignore reverse
  } else dir = {...nextDir};

  // move snake body
  const newHead = {x:snake[0].x + dir.x, y:snake[0].y + dir.y};
  // wrap-around OR collide? choose collide
  // check wall collision
  if(newHead.x < 0 || newHead.x >= tiles || newHead.y < 0 || newHead.y >= tiles){
    // game over
    state = 'gameover';
    overlayTitle.textContent = 'Game Over';
    overlayText.textContent = `You hit the wall — score ${score}`;
    overlay.style.pointerEvents = 'auto'; overlay.style.display = 'flex';
    playCrash();
    return;
  }

  // copy current snake to prevSnake for interpolation
  prevSnake = snake.map(p=>({x:p.x,y:p.y}));

  // insert head
  snake.unshift(newHead);

  // bomb collision? (trigger explosion sequence)
  for(let i=0;i<bombs.length;i++){
    const b = bombs[i];
    if(b.x===newHead.x && b.y===newHead.y){
      // remove bomb and start explosion animation
      bombs.splice(i,1);
      explosion = {x:newHead.x, y:newHead.y, start: performance.now(), duration: 700};
      state = 'exploding';
      playExplosion();
      return;
    }
  }

  // collision with self
  for(let i=1;i<snake.length;i++){
    if(posEq(snake[i],newHead)){
      state = 'gameover';
      overlayTitle.textContent = 'Game Over';
      overlayText.textContent = `You collided — score ${score}`;
      overlay.style.pointerEvents = 'auto'; overlay.style.display = 'flex';
      playCrash();
      return;
    }
  }

  // eat food?
  if(food && newHead.x===food.x && newHead.y===food.y){
    score += 1; scoreEl.textContent = score; playEat(); playScorePing();
    // update high score if beaten
    if(score > highScore){
      highScore = score;
      try{ localStorage.setItem('og-snake-high', String(highScore)); }catch(e){}
      if(highEl) highEl.textContent = highScore;
    }
    food = spawnFood();
    // occasionally spawn a bomb when food is eaten
    if(Math.random() < 0.28 && bombs.length < 2){
      const b = spawnBomb(); if(b) bombs.push(b);
    }
    // speed up slightly every few points
    if(score%4===0) tickMs = Math.max(60, tickMs - 6);
  } else {
    // remove tail
    snake.pop();
  }
}

function roundRect(ctx,x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
}

// Main loop
function loop(now){
  if(!lastTick) lastTick = now;
  // progress logical ticks
  if(state === 'playing'){
    const elapsed = now - lastTick;
    if(elapsed >= tickMs){
      // one or multiple ticks if lag
      const ticks = Math.floor(elapsed / tickMs);
      for(let i=0;i<ticks;i++){
        tick();
        lastTick += tickMs;
        if(state !== 'playing') break; // stop if gameover
      }
    }
  } else {
    // not playing, make sure to capture lastTick for interpolation
    lastTick = now;
  }

  // render
  render(now);
  requestAnimationFrame(loop);
}

// Controls
window.addEventListener('keydown', (e)=>{
  const map = {
    ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0],
    w:[0,-1], s:[0,1], a:[-1,0], d:[1,0]
  };
  const key = e.key;
  if(map[key]){
    e.preventDefault();
    const [x,y] = map[key];
    nextDir = {x,y};
    if(state==='idle') startGame();
  }
});

// touch swipe
let touchStart = null;
window.addEventListener('touchstart', (e)=>{ if(e.touches && e.touches[0]) touchStart = {x:e.touches[0].clientX, y:e.touches[0].clientY}; });
window.addEventListener('touchend', (e)=>{
  if(!touchStart) return; const touch = (e.changedTouches && e.changedTouches[0]); if(!touch) return;
  const dx = touch.clientX - touchStart.x; const dy = touch.clientY - touchStart.y;
  const absX = Math.abs(dx), absY = Math.abs(dy);
  const thresh = 30;
  if(Math.max(absX,absY) < thresh) return;
  if(absX > absY) nextDir = {x: dx>0?1:-1, y:0}; else nextDir = {x:0,y: dy>0?1:-1};
  if(state==='idle') startGame();
  touchStart = null;
});

startBtn.addEventListener('click', ()=>{ if(state!=='playing') startGame(); });
restartBtn.addEventListener('click', ()=>{ restart(true); });
if(playAgainBtn) playAgainBtn.addEventListener('click', ()=>{ restart(true); });
// Restart resets speed and game; optionally start immediately
function restart(startNow = false){
  tickMs = 110; // restore base speed
  resetGame();
  state = 'idle';
  overlayTitle.textContent = 'Ready';
  overlayText.textContent = 'Press Start or use arrow keys to play';
  overlay.style.display = 'flex'; overlay.style.pointerEvents = 'auto';
  updateMuteUI();
  if(startNow) setTimeout(startGame, 80);
}
// Start the game: hide overlay, ensure audio, and set playing state
function startGame(){
  if(state === 'playing') return;
  overlay.style.display = 'none'; overlay.style.pointerEvents = 'none';
  state = 'playing';
  if(soundToggle.checked) ensureAudio();
  lastTick = performance.now();
}
// Mute UI helper and persistence
function updateMuteUI(){
  if(!muteBtn) return;
  muteBtn.textContent = soundToggle.checked ? '🔊' : '🔇';
  muteBtn.title = soundToggle.checked ? 'Mute sounds' : 'Unmute sounds';
}

if(muteBtn){
  muteBtn.addEventListener('click', ()=>{
    soundToggle.checked = !soundToggle.checked;
    localStorage.setItem('og-snake-sound', soundToggle.checked? '1':'0');
    updateMuteUI();
    if(soundToggle.checked) ensureAudio();
  });
}

soundToggle.addEventListener('change', ()=>{
  localStorage.setItem('og-snake-sound', soundToggle.checked? '1':'0');
  updateMuteUI();
  if(soundToggle.checked) ensureAudio();
});

const stored = localStorage.getItem('og-snake-sound'); if(stored==='0') soundToggle.checked = false; updateMuteUI();
function render(now){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const alpha = Math.min(1, (now - lastTick) / tickMs);

  // background grid subtle
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  ctx.fillRect(0,0,tileSize*tiles,tileSize*tiles);
  ctx.restore();

  // draw food
  if(food){
    const fx = (food.x + 0.5) * tileSize;
    const fy = (food.y + 0.5) * tileSize;
    // draw a colored circle behind the emoji to ensure visibility
    ctx.save();
    ctx.fillStyle = 'rgba(255,200,80,0.95)';
    ctx.beginPath(); ctx.arc(fx, fy, Math.max(8, tileSize*0.36), 0, Math.PI*2); ctx.fill();
    ctx.restore();
    ctx.font = `${Math.floor(tileSize*0.9)}px serif`;
    ctx.fillText(food.emoji, fx, fy + 2);
  }

  // draw bombs
  if(bombs && bombs.length){
    for(const b of bombs){
      const bx = (b.x + 0.5) * tileSize;
      const by = (b.y + 0.5) * tileSize;
      // dark backing
      ctx.save();
      ctx.fillStyle = 'rgba(30,30,30,0.95)';
      ctx.beginPath(); ctx.arc(bx, by, Math.max(8, tileSize*0.36), 0, Math.PI*2); ctx.fill();
      ctx.restore();
      // little fuse glow
      ctx.save(); ctx.fillStyle = 'rgba(255,160,60,0.9)'; ctx.beginPath(); ctx.arc(bx - tileSize*0.18, by - tileSize*0.32, Math.max(3, tileSize*0.08), 0, Math.PI*2); ctx.fill(); ctx.restore();
      ctx.font = `${Math.floor(tileSize*0.9)}px serif`;
      ctx.fillText(b.emoji || bombEmoji, bx, by + 2);
    }
  }

  // explosion animation (when triggered by hitting a bomb)
  if(explosion){
    const t0 = explosion.start;
    const dur = explosion.duration || 600;
    const elapsed = Math.max(0, performance.now() - t0);
    const p = Math.min(1, elapsed / dur);
    const ex = (explosion.x + 0.5) * tileSize;
    const ey = (explosion.y + 0.5) * tileSize;
    // expanding core
    ctx.save();
    const coreR = tileSize * (0.4 + p * 2.8);
    const grd = ctx.createRadialGradient(ex, ey, coreR*0.15, ex, ey, coreR);
    grd.addColorStop(0, `rgba(255,220,100,${0.95 - p*0.6})`);
    grd.addColorStop(0.5, `rgba(255,120,40,${0.6 - p*0.5})`);
    grd.addColorStop(1, `rgba(120,20,20,${0.28 - p*0.2})`);
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(ex, ey, coreR, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    // particles
    ctx.save();
    const parts = 14;
    for(let i=0;i<parts;i++){
      const ang = (i / parts) * Math.PI*2 + (p * 2.5);
      const dist = coreR * (0.6 + Math.random()*1.6 + p*2.2);
      const rx = ex + Math.cos(ang) * dist;
      const ry = ey + Math.sin(ang) * dist;
      ctx.fillStyle = `rgba(255,${160+Math.floor(80*Math.random())},${40},${0.9 - p})`;
      ctx.beginPath(); ctx.arc(rx, ry, Math.max(2, tileSize*0.06*(1-p)), 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
    // when finished, finalize to gameover state and show overlay
    if(elapsed >= dur){
      explosion = null;
      state = 'gameover';
      overlayTitle.textContent = 'Game Over';
      overlayText.textContent = `You hit a bomb — score ${score}`;
      overlay.style.pointerEvents = 'auto'; overlay.style.display = 'flex';
    }
  }

  // build interpolated center points for the snake
  const centers = [];
  for(let i=0;i<snake.length;i++){
    const cur = snake[i] || snake[snake.length-1];
    const prv = prevSnake[i] || prevSnake[prevSnake.length-1] || cur;
    const cx = (prv.x + (cur.x - prv.x) * alpha) * tileSize + tileSize*0.5;
    const cy = (prv.y + (cur.y - prv.y) * alpha) * tileSize + tileSize*0.5;
    centers.push({x:cx,y:cy});
  }

  if(centers.length>1){
    // draw smooth body as a thick stroked path (rounded caps) to make it continuous
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(8, tileSize*0.9);
    // base stroke color - slight purple tint
    ctx.strokeStyle = 'rgba(100,60,200,0.9)';
    ctx.beginPath();
    ctx.moveTo(centers[0].x, centers[0].y);
    for(let i=1;i<centers.length;i++) ctx.lineTo(centers[i].x, centers[i].y);
    ctx.stroke();
    ctx.restore();
  }

  // draw segment circles on top to provide color variation and less blocky feel
  for(let i=0;i<centers.length;i++){
    const p = centers[i];
    if(i===0){
      // head: draw a directional triangle
      // head drawing (green glow version below)
          // head: draw a directional triangle with a green glow
          const hr = Math.max(12, tileSize*0.62);
          const dx = dir.x || 0; const dy = dir.y || 0;
          const px = -dy; const py = dx;
          const tip = {x: p.x + dx * hr * 0.9, y: p.y + dy * hr * 0.9};
          const base1 = {x: p.x + px * hr * 0.6 - dx * hr * 0.4, y: p.y + py * hr * 0.6 - dy * hr * 0.4};
          const base2 = {x: p.x - px * hr * 0.6 - dx * hr * 0.4, y: p.y - py * hr * 0.6 - dy * hr * 0.4};
          // faint halo behind the head
          ctx.save();
          ctx.fillStyle = 'rgba(34,197,94,0.08)';
          ctx.beginPath(); ctx.arc(p.x, p.y, hr * 1.15, 0, Math.PI*2); ctx.fill();
          ctx.restore();
          // triangle with green glow (shadow)
          ctx.save();
          ctx.shadowColor = 'rgba(34,197,94,0.85)';
          ctx.shadowBlur = hr * 1.1;
          ctx.fillStyle = 'rgba(124,58,237,1)';
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(base1.x, base1.y);
          ctx.lineTo(base2.x, base2.y);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          // inner highlight triangle scaled relative to head
          ctx.save();
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.moveTo(p.x + dx * hr * 0.55, p.y + dy * hr * 0.55);
          ctx.lineTo(p.x + px * hr * 0.28 - dx * hr * 0.12, p.y + py * hr * 0.28 - dy * hr * 0.12);
          ctx.lineTo(p.x - px * hr * 0.28 - dx * hr * 0.12, p.y - py * hr * 0.28 - dy * hr * 0.12);
          ctx.closePath(); ctx.fill();
          ctx.restore();
    } else {
      // body segment: draw geometric shape inside
      ctx.save();
      const t = i / Math.max(1, centers.length-1);
      const r = Math.round(34 + (124-34)*t);
      const g = Math.round(197 + (58-197)*t);
      const b = Math.round(94 + (237-94)*t);
      // outer fill subtle (follows gradient)
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const innerR = Math.max(6, tileSize*0.36);
      // draw a small polygon shape inside the segment
      const shapes = ['square','diamond','triangle','hex'];
      const shape = shapes[i % shapes.length];
      ctx.beginPath();
      if(shape === 'square'){
        ctx.rect(p.x - innerR*0.7, p.y - innerR*0.7, innerR*1.4, innerR*1.4);
        ctx.fill();
      } else if(shape === 'diamond'){
        drawPolygon(ctx, p.x, p.y, innerR*0.9, 4, Math.PI/4);
        ctx.fill();
      } else if(shape === 'triangle'){
        drawPolygon(ctx, p.x, p.y, innerR*0.95, 3, 0);
        ctx.fill();
      } else if(shape === 'hex'){
        drawPolygon(ctx, p.x, p.y, innerR*0.9, 6, Math.PI/6);
        ctx.fill();
      }
      // add a small inner highlight
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      drawPolygon(ctx, p.x, p.y, innerR*0.45, 4, Math.PI/8);
      ctx.fill();
      ctx.restore();
    }
  }
      // (removed debug head cross; head is drawn as triangle above)

  // (white ring around food removed for cleaner visuals)

  // subtle grid lines for reference
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.02)';
  ctx.lineWidth = 1;
  for(let i=1;i<tiles;i++){
    ctx.beginPath(); ctx.moveTo(i*tileSize,0); ctx.lineTo(i*tileSize,tileSize*tiles); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,i*tileSize); ctx.lineTo(tileSize*tiles,i*tileSize); ctx.stroke();
  }
  ctx.restore();

  // (debug HUD removed) keep header showing only score
}

// draw regular polygon helper
function drawPolygon(ctx, x, y, radius, sides, rotation = 0){
  if(sides < 3) return;
  const step = (Math.PI * 2) / sides;
  ctx.beginPath();
  for(let i=0;i<sides;i++){
    const a = rotation + i * step;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if(i===0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
