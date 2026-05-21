/**
 * Neon Overdrive: Zombie Survival
 * Jeu complet en Vanilla JavaScript utilisant l'API HTML5 Canvas
 */

// --- CONFIGURATION ET ÉLÉMENTS DU DOM ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const hud = document.getElementById('hud');

const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');

const scoreVal = document.getElementById('score-val');
const waveVal = document.getElementById('wave-val');
const healthBar = document.getElementById('health-bar');
const finalScore = document.getElementById('final-score');
const finalWave = document.getElementById('final-wave');

// --- ÉTAT DU JEU ---
let gameActive = false;
let score = 0;
let wave = 1;
let lastTime = 0;

// Propriétés du Joueur
const player = {
    x: 0,
    y: 0,
    radius: 18,
    color: '#00f0ff',
    angle: 0,
    maxHealth: 100,
    health: 100,
    shootCooldown: 250, // Temps en ms entre chaque tir
    lastShot: 0
};

// Listes d'entités
let bullets = [];
let zombies = [];
let particles = [];

// Position de la cible (visée souris ou tactile)
const target = { x: 0, y: 0 };

// Configuration du cycle des vagues
let zombieSpawnRate = 2000; // Un zombie toutes les 2 secondes au début
let lastZombieSpawn = 0;
let zombiesKilledInWave = 0;
let zombiesRequiredForNextWave = 10;

// --- CONTEXTE AUDIO SIMULÉ ---
// Système audio Web Audio API natif pour générer des sons synthétiques sans fichiers externes
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playLaserSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
}

function playExplosionSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.3);
    gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.3);
}

function playHurtSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(120, audioCtx.currentTime);
    osc.frequency.setValueAtTime(60, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
}


// --- ÉVÉNEMENTS & REASSIGMENT DES DIMENSIONS ---
function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    
    // Recentrer le joueur dynamiquement
    if (!gameActive) {
        player.x = canvas.width / 2;
        player.y = canvas.height / 2;
    }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Gestion des contrôles (Souris et Tactile)
function updateTargetPosition(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    target.x = clientX - rect.left;
    target.y = clientY - rect.top;
}

window.addEventListener('mousemove', (e) => {
    updateTargetPosition(e.clientX, e.clientY);
});

window.addEventListener('touchmove', (e) => {
    if(e.touches.length > 0) {
        updateTargetPosition(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: true });


// --- ENGIN LOGIQUE DU JEU (CLASSES ET ENTITÉS) ---

class Bullet {
    constructor(x, y, angle) {
        this.x = x;
        this.y = y;
        this.speed = 7;
        this.radius = 3;
        this.color = '#ff007f'; // Rose néon
        this.vx = Math.cos(angle) * this.speed;
        this.vy = Math.sin(angle) * this.speed;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
    }

    draw() {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.restore();
    }
}

class Zombie {
    constructor(x, y, waveModifier) {
        this.x = x;
        this.y = y;
        this.radius = 14;
        this.color = '#39ff14'; // Vert néon
        // Augmentation progressive de la vitesse selon la vague
        this.speed = 1.2 + (waveModifier * 0.15); 
        this.health = 1 + Math.floor(waveModifier * 0.3);
    }

    update() {
        // Trajectoire directe vers le joueur central
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 0) {
            this.x += (dx / distance) * this.speed;
            this.y += (dy / distance) * this.speed;
        }
    }

    draw() {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 12;
        ctx.shadowColor = this.color;
        ctx.fill();
        
        // Cœur de l'ennemi (effet esthétique supplémentaire)
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius / 2, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.restore();
    }
}

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.radius = Math.random() * 3 + 1;
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 4 + 1;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.alpha = 1;
        this.decay = Math.random() * 0.02 + 0.015;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.alpha -= this.decay;
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 5;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.restore();
    }
}

// Spawner de zombies en périphérie de l'écran
function spawnZombie() {
    let x, y;
    // Détermination d'un point aléatoire hors-champ
    if (Math.random() < 0.5) {
        x = Math.random() < 0.5 ? -30 : canvas.width + 30;
        y = Math.random() * canvas.height;
    } else {
        x = Math.random() * canvas.width;
        y = Math.random() < 0.5 ? -30 : canvas.height + 30;
    }
    zombies.push(new Zombie(x, y, wave));
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 12; i++) {
        particles.push(new Particle(x, y, color));
    }
}

// --- BOUCLE PRINCIPALE ET LOGIQUE ---

function initGame() {
    // S'assurer que le contexte audio est réactivé suite aux règles des navigateurs
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    score = 0;
    wave = 1;
    zombiesKilledInWave = 0;
    zombiesRequiredForNextWave = 10;
    zombieSpawnRate = 2000;
    
    player.health = player.maxHealth;
    player.x = canvas.width / 2;
    player.y = canvas.height / 2;

    bullets = [];
    zombies = [];
    particles = [];

    scoreVal.textContent = score;
    waveVal.textContent = wave;
    healthBar.style.width = '100%';

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    hud.classList.remove('hidden');

    gameActive = true;
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
}

function endGame() {
    gameActive = false;
    hud.classList.add('hidden');
    gameOverScreen.classList.remove('hidden');
    finalScore.textContent = score;
    finalWave.textContent = wave;
}

function gameLoop(currentTime) {
    if (!gameActive) return;

    requestAnimationFrame(gameLoop);

    // Calcul du deltaTime pour la fluidité
    const dt = currentTime - lastTime;
    lastTime = currentTime;

    // Nettoyage arrière-plan avec effet de traînée cyber
    ctx.fillStyle = 'rgba(5, 5, 10, 0.25)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grille de fond technologique subtile
    drawGrid();

    // 1. MISE À JOUR DU JOUEUR (Visée automatique constante)
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    player.angle = Math.atan2(dy, dx);

    // Tir automatique basé sur le cooldown
    if (currentTime - player.lastShot > player.shootCooldown) {
        bullets.push(new Bullet(player.x, player.y, player.angle));
        playLaserSound();
        player.lastShot = currentTime;
    }

    // Dessin du joueur
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    
    // Corps principal
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.shadowBlur = 15;
    ctx.shadowColor = player.color;
    ctx.fill();

    // Canon directionnel
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, -4, player.radius + 8, 8);
    ctx.restore();

    // 2. GESTION DES PROJECTILES
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.update();
        b.draw();

        // Sortie d'écran
        if (b.x < 0 || b.x > canvas.width || b.y < 0 || b.y > canvas.height) {
            bullets.splice(i, 1);
        }
    }

    // 3. APPARITION PROGRESSIVE DES ENNEMIS
    if (currentTime - lastZombieSpawn > zombieSpawnRate) {
        spawnZombie();
        lastZombieSpawn = currentTime;
    }

    // 4. LOGIQUE ET COLLISIONS DES ZOMBIES
    for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        z.update();
        z.draw();

        // Collision avec le joueur
        const distToPlayer = Math.hypot(player.x - z.x, player.y - z.y);
        if (distToPlayer < player.radius + z.radius) {
            player.health -= 15; // Dégâts subis
            healthBar.style.width = `${Math.max(0, (player.health / player.maxHealth) * 100)}%`;
            createExplosion(z.x, z.y, '#ff003c');
            playHurtSound();
            zombies.splice(i, 1);

            if (player.health <= 0) {
                endGame();
                return;
            }
            continue;
        }

        // Collision avec les balles
        for (let j = bullets.length - 1; j >= 0; j--) {
            const b = bullets[j];
            const distToBullet = Math.hypot(b.x - z.x, b.y - z.y);

            if (distToBullet < z.radius + b.radius) {
                z.health--;
                bullets.splice(j, 1);

                if (z.health <= 0) {
                    createExplosion(z.x, z.y, z.color);
                    playExplosionSound();
                    zombies.splice(i, 1);
                    
                    // Progression score et vagues
                    score += 10;
                    scoreVal.textContent = score;
                    zombiesKilledInWave++;

                    // Passage à la vague suivante ?
                    if (zombiesKilledInWave >= zombiesRequiredForNextWave) {
                        wave++;
                        waveVal.textContent = wave;
                        zombiesKilledInWave = 0;
                        zombiesRequiredForNextWave += 5;
                        zombieSpawnRate = Math.max(500, zombieSpawnRate - 250); // Accélération des spawns
                        player.shootCooldown = Math.max(120, player.shootCooldown - 15); // Amélioration cadence de tir joueur
                    }
                }
                break;
            }
        }
    }

    // 5. GESTION DES PARTICULES DYNAMIQUES
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.update();
        if (p.alpha <= 0) {
            particles.splice(i, 1);
        } else {
            p.draw();
        }
    }
}

// Fonction utilitaire pour dessiner le fond quadrillé
function drawGrid() {
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.04)';
    ctx.lineWidth = 1;
    const gridSize = 40;
    
    for (let x = 0; x < canvas.width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }
}

// --- INITIALISATION DES BOUTONS INTERFACES ---
startBtn.addEventListener('click', initGame);
restartBtn.addEventListener('click', initGame);