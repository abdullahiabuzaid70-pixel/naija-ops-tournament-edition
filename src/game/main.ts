import * as Phaser from 'phaser';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;
export const WORLD_W = 1600;
export const WORLD_H = 1200;

export const COLORS = {
    BACKGROUND: 0x0b0f12,
    TEXT: '#ffffff',
    GREEN: 0x008751,
    GOLD: 0xfbbf24,
    RED: 0xef4444,
    CYAN: 0x38bdf8,
    PURPLE: 0xa855f7,
} as const;

export type GamePhase = 'BOOT' | 'MENU' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED' | 'LEADERBOARD';
export type MissionType = 'hostage_rescue' | 'intel_extraction' | 'vip_escort';
export type WeaponId = 'pistol' | 'ak47' | 'vector' | 'sniper';
export type CamoSkin = 'jungle' | 'seaops' | 'desert' | 'blackout';

export interface LeaderboardEntry {
    name: string;
    score: number;
    date: string;
}

export interface HUDData {
    hp: number; maxHp: number; armor: number; maxArmor: number;
    ammo: number; maxAmmo: number; totalAmmo: number;
    weaponName: string; grenades: number; missionType: string;
    objectivesDone: number; objectivesTotal: number;
    timeElapsed: number; score: number; kills: number; accuracy: number;
    miniMapData: string;
}

export interface MissionResult {
    victory: boolean; time: number; score: number; kills: number; accuracy: number;
    rankXp: number; rewards: number; missionType: string; rankTier: string;
}

export interface StartMissionData {
    mode: string; missionType: string; camo: string; weaponId: string; isDaily?: boolean;
}

export const EVT_PHASE_CHANGED = 'phase-changed';
export const EVT_HUD_UPDATED = 'hud-updated';
export const EVT_MISSION_COMPLETED = 'mission-completed';
export const EVT_START_MISSION = 'start-mission';
export const EVT_PAUSE_GAME = 'pause-game';
export const EVT_RESTART_MISSION = 'restart-mission';
export const EVT_PLAYER_SHOOT = 'player-shoot';
export const EVT_PLAYER_RELOAD = 'player-reload';
export const EVT_PLAYER_GRENADE = 'player-grenade';
export const EVT_PLAYER_JOYSTICK = 'player-joystick';
export const EVT_PLAYER_AIM = 'player-aim';

const WEAPONS: Record<WeaponId, { name: string; damage: number; magSize: number; fireRate: number; reloadTime: number; spread: number }> = {
    pistol:   { name: 'Tactical 9mm Pistol', damage: 25, magSize: 12, fireRate: 400, reloadTime: 1500, spread: 0.03 },
    ak47:     { name: 'Naija Special AK-47', damage: 45, magSize: 30, fireRate: 100, reloadTime: 2500, spread: 0.08 },
    vector:   { name: 'Vector SMG', damage: 20, magSize: 35, fireRate: 71, reloadTime: 1800, spread: 0.06 },
    sniper:   { name: 'DMR-50 Sniper', damage: 100, magSize: 5, fireRate: 1200, reloadTime: 3000, spread: 0.005 },
};

const RANK_TIERS = [
    { name: 'Bronze Operative', minXp: 0 },
    { name: 'Silver Commando', minXp: 500 },
    { name: 'Gold Vanguard', minXp: 1500 },
    { name: 'Platinum Ghost', minXp: 3500 },
    { name: 'Diamond Striker', minXp: 6500 },
    { name: 'Naija Legend', minXp: 10000 },
];

function getRankTier(xp: number) {
    let tier: string = RANK_TIERS[0].name;
    for (const t of RANK_TIERS) { if (xp >= t.minXp) tier = t.name; }
    return tier;
}

export const EventBus = new Phaser.Events.EventEmitter();

const StartGame = (parent: string) => {
    const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.AUTO,
        width: GAME_WIDTH,
        height: GAME_HEIGHT,
        parent,
        backgroundColor: '#0b0f12',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 } } },
        scene: [Game],
    };
    return new Phaser.Game(config);
};

// Helper: safely set velocity on any Arcade sprite body
function setBodyVel(sprite: Phaser.GameObjects.Sprite, vx: number, vy: number) {
    const b = sprite.body;
    if (b && b instanceof Phaser.Physics.Arcade.Body) {
        b.velocity.x = vx;
        b.velocity.y = vy;
    }
}

// Helper: check if a game object has an Arcade body
function hasArcadeBody(obj: Phaser.GameObjects.GameObject): obj is Phaser.Physics.Arcade.Sprite {
    return obj instanceof Phaser.Physics.Arcade.Sprite && obj.body instanceof Phaser.Physics.Arcade.Body;
}

export class Game extends Phaser.Scene {
    private player!: Phaser.GameObjects.Sprite;
    private bullets!: Phaser.Physics.Arcade.Group;
    private enemies!: Phaser.Physics.Arcade.Group;
    private coverObjects!: Phaser.Physics.Arcade.StaticGroup;
    private keys!: Record<string, Phaser.Input.Keyboard.Key>;
    private joystickActive = false;
    private joystickDir = { x: 0, y: 0 };
    private aimAngle = 0;
    private aimActive = false;
    private shootActive = false;
    private currentWeapon!: typeof WEAPONS.pistol;
    private ammoInMag = 12;
    private reserveAmmo = 60;
    private reloading = false;
    private lastFire = 0;
    private hp = 100;
    private maxHp = 100;
    private armor = 0;
    private maxArmor = 0;
    private grenades = 2;
    private kills = 0;
    private shotsFired = 0;
    private shotsHit = 0;
    private missionTime = 0;
    private missionScore = 0;
    private objectivesDone = 0;
    private objectivesTotal = 3;
    private missionType: MissionType = 'hostage_rescue';
    private phase: GamePhase = 'MENU';
    private countdownValue = 3;
    private hostObjectives: Phaser.GameObjects.Sprite[] = [];
    private intelTerminals: Phaser.GameObjects.Sprite[] = [];
    private vipNPC: Phaser.GameObjects.Sprite | null = null;
    private extractionZone: Phaser.GameObjects.Rectangle | null = null;
    private muzzleFlash!: Phaser.GameObjects.Sprite;
    private minimap!: Phaser.GameObjects.Graphics;
    private enemySpawnTimer: Phaser.Time.TimerEvent | null = null;
    private hudUpdateTimer: Phaser.Time.TimerEvent | null = null;
    private missionComplete = false;
    private paused = false;
    private camoColor = 0x2d6a4f;
    private flashbangActive = false;
    // Particle managers — Phaser 4 returns ParticleEmitterManager
    private sparkMgr!: any;
    private smokeMgr!: any;

    constructor() { super('Game'); }

    preload() {
        this.load.audio('sfx_button', 'assets/audio/sfx_button.mp3');
        this.load.audio('sfx_hit', 'assets/audio/sfx_hit.mp3');
        this.load.audio('sfx_explosion', 'assets/audio/sfx_explosion.mp3');
        this.load.audio('sfx_win', 'assets/audio/sfx_win.mp3');
        this.load.audio('sfx_gameover', 'assets/audio/sfx_gameover.mp3');
        this.load.audio('bgm_action', 'assets/audio/bgm_action.mp3');
        this.load.audio('sfx_jump', 'assets/audio/sfx_jump.mp3');
        this.load.audio('sfx_collect', 'assets/audio/sfx_collect.mp3');
        this.load.audio('sfx_powerup', 'assets/audio/sfx_powerup.mp3');
        this.load.audio('bgm_chill', 'assets/audio/bgm_chill.mp3');
        this.load.image('fx_spark', 'assets/fx/spark.png');
        this.load.image('fx_smoke', 'assets/fx/smoke.png');
        this.load.image('fx_glow', 'assets/fx/glow.png');
        this.load.image('fx_star', 'assets/fx/star.png');
    }

    create() {
        EventBus.on(EVT_START_MISSION, this.handleStartMission, this);
        EventBus.on(EVT_RESTART_MISSION, this.restartMission, this);
        EventBus.on(EVT_PAUSE_GAME, this.handlePause, this);
        EventBus.on(EVT_PLAYER_SHOOT, (data: { active: boolean }) => { this.shootActive = data.active; }, this);
        EventBus.on(EVT_PLAYER_RELOAD, () => { this.startReload(); }, this);
        EventBus.on(EVT_PLAYER_GRENADE, () => { this.throwGrenade(); }, this);
        EventBus.on(EVT_PLAYER_JOYSTICK, (data: { x: number; y: number; active: boolean }) => {
            this.joystickActive = data.active;
            this.joystickDir = { x: data.x, y: data.y };
        }, this);
        EventBus.on(EVT_PLAYER_AIM, (data: { angle: number; active: boolean }) => {
            this.aimActive = data.active;
            this.aimAngle = data.angle;
        }, this);

        this.cameras.main.setBackgroundColor(COLORS.BACKGROUND);
        this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
        this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);

        this.generateTextures();
        this.createLevel();

        // Player — use physics.add.sprite for Arcade body
        this.player = this.physics.add.sprite(WORLD_W / 2, WORLD_H / 2, 'player') as Phaser.Physics.Arcade.Sprite;
        this.player.setScale(1.2);
        const pBody = this.player.body;
        if (pBody instanceof Phaser.Physics.Arcade.Body) {
            pBody.setCollideWorldBounds(true);
            pBody.setSize(24, 24);
        }
        this.player.setDepth(10);

        this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

        this.bullets = this.physics.add.group({ maxSize: 200 });
        this.enemies = this.physics.add.group();
        this.coverObjects = this.physics.add.staticGroup();

        // Spark particles — disabled (Phaser 4 API incompatibility)
        this.sparkMgr = null as any;

        this.muzzleFlash = this.add.sprite(0, 0, 'muzzle_flash').setScale(0.5).setAlpha(0).setDepth(20);
        this.minimap = this.add.graphics().setDepth(100);

        this.keys = this.input.keyboard!.addKeys('W,A,S,D,SPACE,R,G,ESC,P,1,2,3,UP,DOWN,LEFT,RIGHT') as Record<string, Phaser.Input.Keyboard.Key>;

        this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
            if (!this.paused && !this.joystickActive) {
                const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
                this.aimAngle = Math.atan2(wp.y - this.player.y, wp.x - this.player.x);
                this.aimActive = true;
            }
        });

        this.input.on('pointerdown', () => { if (!this.paused && this.phase === 'PLAYING') this.shootActive = true; });
        this.input.on('pointerup', () => { this.shootActive = false; });

        this.input.keyboard!.on('keydown-ESC', () => {
            if (this.phase === 'PLAYING' || this.phase === 'PAUSED') EventBus.emit(EVT_PAUSE_GAME, { paused: !this.paused });
        });
        this.input.keyboard!.on('keydown-P', () => {
            if (this.phase === 'PLAYING' || this.phase === 'PAUSED') EventBus.emit(EVT_PAUSE_GAME, { paused: !this.paused });
        });

        this.hudUpdateTimer = this.time.addEvent({ delay: 250, callback: this.updateHUD, callbackScope: this, loop: true });
        EventBus.emit(EVT_PHASE_CHANGED, { phase: 'MENU' });
    }

    generateTextures() {
        const pg = this.add.graphics();
        pg.fillStyle(this.camoColor, 1); pg.fillCircle(0, 0, 12);
        pg.fillStyle(0x1b4332, 1); pg.fillCircle(-4, -6, 5);
        pg.fillStyle(0xd4a574, 1); pg.fillCircle(0, -6, 3);
        pg.fillStyle(0x111111, 1); pg.fillCircle(-1, -7, 1); pg.fillCircle(1, -7, 1);
        pg.generateTexture('player', 24, 24); pg.clear();

        const eg = this.add.graphics();
        eg.fillStyle(0x8b4513, 1); eg.fillCircle(0, 0, 12);
        eg.fillStyle(0x2d2d2d, 1); eg.fillCircle(-4, -6, 5);
        eg.fillStyle(0x5c4033, 1); eg.fillCircle(0, -6, 3);
        eg.fillStyle(0xff0000, 1); eg.fillCircle(-1, -7, 1); eg.fillCircle(1, -7, 1);
        eg.generateTexture('enemy', 24, 24); eg.clear();

        const bg = this.add.graphics();
        bg.fillStyle(0xfbbf24, 1); bg.fillCircle(0, 0, 3);
        bg.generateTexture('bullet', 6, 6); bg.clear();

        const cg = this.add.graphics();
        cg.fillStyle(0x8B7355, 1); cg.fillRect(-20, -8, 40, 16);
        cg.fillStyle(0x6B5344, 1); cg.fillRect(-18, -6, 36, 12);
        cg.generateTexture('cover', 40, 16); cg.clear();

        const wg = this.add.graphics();
        wg.fillStyle(0x334155, 1); wg.fillRect(-30, -4, 60, 8);
        wg.generateTexture('wall', 60, 8); wg.clear();

        const hg = this.add.graphics();
        hg.fillStyle(0x38bdf8, 1); hg.fillCircle(0, 0, 10);
        hg.fillStyle(0xffffff, 1); hg.fillCircle(0, -5, 4);
        hg.fillStyle(0x000000, 1); hg.fillCircle(-1, -6, 1); hg.fillCircle(1, -6, 1);
        hg.generateTexture('hostage', 20, 20); hg.clear();

        const vg = this.add.graphics();
        vg.fillStyle(0xa855f7, 1); vg.fillCircle(0, 0, 10);
        vg.fillStyle(0xffffff, 1); vg.fillCircle(0, -5, 4);
        vg.fillStyle(0x000000, 1); vg.fillCircle(-1, -6, 1); vg.fillCircle(1, -6, 1);
        vg.fillStyle(0xfbbf24, 1); vg.fillCircle(0, 2, 3);
        vg.generateTexture('vip', 20, 20); vg.clear();

        const tg = this.add.graphics();
        tg.fillStyle(0x1e293b, 1); tg.fillRect(-12, -16, 24, 32);
        tg.fillStyle(0x38bdf8, 1); tg.fillRect(-10, -14, 20, 18);
        tg.fillStyle(0x00ff00, 1); tg.fillCircle(0, 0, 3);
        tg.generateTexture('terminal', 24, 32); tg.clear();

        const zg = this.add.graphics();
        zg.lineStyle(3, 0x00ff00, 0.8); zg.strokeCircle(0, 0, 30);
        zg.fillStyle(0x00ff00, 0.15); zg.fillCircle(0, 0, 30);
        zg.generateTexture('extract_zone', 60, 60); zg.clear();

        const gg = this.add.graphics();
        gg.fillStyle(0x4a5568, 1); gg.fillCircle(0, 0, 6);
        gg.fillStyle(0x2d3748, 1); gg.fillCircle(0, 0, 4);
        gg.generateTexture('grenade', 12, 12); gg.clear();

        const exg = this.add.graphics();
        exg.fillStyle(0xff6600, 1); exg.fillCircle(0, 0, 20);
        exg.fillStyle(0xffcc00, 1); exg.fillCircle(0, 0, 10);
        exg.fillStyle(0xffffff, 1); exg.fillCircle(0, 0, 4);
        exg.generateTexture('explosion', 40, 40); exg.clear();

        const sg = this.add.graphics();
        sg.fillStyle(0x666666, 0.5); sg.fillCircle(0, 0, 15);
        sg.generateTexture('smoke', 30, 30); sg.clear();

        const mg = this.add.graphics();
        mg.fillStyle(0xffaa00, 1); mg.fillTriangle(0, -12, -6, 4, 6, 4);
        mg.fillStyle(0xffff00, 1); mg.fillTriangle(0, -8, -3, 2, 3, 2);
        mg.generateTexture('muzzle_flash', 12, 16); mg.clear();

        const bpg = this.add.graphics();
        bpg.fillStyle(0xff0000, 1); bpg.fillCircle(0, 0, 4);
        bpg.fillCircle(-3, 2, 2); bpg.fillCircle(3, -2, 2);
        bpg.generateTexture('blood', 8, 8); bpg.clear();

        const casg = this.add.graphics();
        casg.fillStyle(0xd4a017, 1); casg.fillRect(-1, -3, 2, 6);
        casg.generateTexture('brass', 2, 6); casg.clear();
    }

    createLevel() {
        const rng = (min: number, max: number) => Phaser.Math.Between(min, max);

        for (let x = 0; x < WORLD_W; x += 60) {
            this.coverObjects.create(x, 0, 'wall').setImmovable(true);
            this.coverObjects.create(x, WORLD_H, 'wall').setImmovable(true);
        }
        for (let y = 0; y < WORLD_H; y += 60) {
            this.coverObjects.create(0, y, 'wall').setImmovable(true);
            this.coverObjects.create(WORLD_W, y, 'wall').setImmovable(true);
        }

        for (let i = 0; i < 40; i++) {
            const x = rng(100, WORLD_W - 100);
            const y = rng(100, WORLD_H - 100);
            const isWall = Math.random() > 0.5;
            const obj = this.coverObjects.create(x, y, isWall ? 'wall' : 'cover').setImmovable(true);
            if (isWall) { obj.setRotation(Math.random() * Math.PI); obj.setScale(rng(0.8, 1.5)); }
        }

        if (this.missionType === 'hostage_rescue') {
            for (let i = 0; i < 3; i++) {
                const h = this.physics.add.sprite(rng(200, WORLD_W - 200), rng(200, WORLD_H - 200), 'hostage') as Phaser.Physics.Arcade.Sprite;
                h.setDepth(5);
                this.hostObjectives.push(h);
            }
            this.extractionZone = this.add.rectangle(WORLD_W - 150, 150, 60, 60, 0x00ff00, 0.3).setDepth(1);
            this.add.sprite(WORLD_W - 150, 150, 'extract_zone').setDepth(1);
        }

        if (this.missionType === 'intel_extraction') {
            for (let i = 0; i < 3; i++) {
                const t = this.physics.add.sprite(rng(200, WORLD_W - 200), rng(200, WORLD_H - 200), 'terminal') as Phaser.Physics.Arcade.Sprite;
                t.setDepth(5);
                this.intelTerminals.push(t);
            }
            this.extractionZone = this.add.rectangle(WORLD_W / 2, WORLD_H - 100, 60, 60, 0x00ff00, 0.3).setDepth(1);
            this.add.sprite(WORLD_W / 2, WORLD_H - 100, 'extract_zone').setDepth(1);
        }

        if (this.missionType === 'vip_escort') {
            this.vipNPC = this.physics.add.sprite(WORLD_W / 2, WORLD_H / 2 + 40, 'vip') as Phaser.Physics.Arcade.Sprite;
            this.vipNPC.setDepth(5);
            const vipBody = this.vipNPC.body;
            if (vipBody instanceof Phaser.Physics.Arcade.Body) {
                vipBody.setCollideWorldBounds(true);
            }
            this.extractionZone = this.add.rectangle(WORLD_W - 150, 150, 60, 60, 0x00ff00, 0.3).setDepth(1);
            this.add.sprite(WORLD_W - 150, 150, 'extract_zone').setDepth(1);
        }

        this.physics.add.overlap(this.player, this.coverObjects, (_o1, _o2) => {}, undefined, this);
        this.physics.add.overlap(this.enemies, this.coverObjects, (_o1, _o2) => {}, undefined, this);
        this.physics.add.overlap(this.bullets, this.coverObjects, (obj1, _obj2) => {
            if (obj1 instanceof Phaser.GameObjects.Sprite) {
                obj1.destroy();
                this.spawnImpactParticles(obj1.x, obj1.y, 0x8B7355);
            }
        }, undefined, this);
    }

    spawnImpactParticles(x: number, y: number, color: number) {
        if (!this.sparkMgr) return;
        this.sparkMgr.setPosition(x, y);
        (this.sparkMgr as any).tint = color;
        this.sparkMgr.explode(6);
    }

    handleStartMission(data: StartMissionData) {
        this.missionType = data.missionType as MissionType;
        this.currentWeapon = WEAPONS[data.weaponId as WeaponId] || WEAPONS.pistol;
        this.ammoInMag = this.currentWeapon.magSize;
        this.reserveAmmo = 60;
        this.hp = this.maxHp;
        this.kills = 0; this.shotsFired = 0; this.shotsHit = 0;
        this.missionTime = 0; this.missionScore = 0;
        this.objectivesDone = 0; this.missionComplete = false; this.paused = false;

        this.player.setPosition(WORLD_W / 2, WORLD_H / 2);
        this.player.setVisible(true);
        this.enemies.clear(true, true);

        this.coverObjects.clear(true, true);
        this.hostObjectives.forEach(h => h.destroy());
        this.intelTerminals.forEach(t => t.destroy());
        if (this.vipNPC) this.vipNPC.destroy();
        this.hostObjectives = []; this.intelTerminals = []; this.vipNPC = null;
        this.createLevel();

        this.spawnEnemies(5);

        if (this.enemySpawnTimer) this.enemySpawnTimer.remove();
        this.enemySpawnTimer = this.time.addEvent({
            delay: 8000, callback: () => { if (!this.missionComplete && !this.paused) this.spawnEnemies(2); }, loop: true,
        });

        this.phase = 'COUNTDOWN';
        EventBus.emit(EVT_PHASE_CHANGED, { phase: 'COUNTDOWN', data: { countdown: 3 } });
        let cd = 3;
        const cdInterval = this.time.addEvent({
            delay: 1000, callback: () => {
                cd--;
                if (cd > 0) EventBus.emit(EVT_PHASE_CHANGED, { phase: 'COUNTDOWN', data: { countdown: cd } });
                else { cdInterval.remove(); this.phase = 'PLAYING'; EventBus.emit(EVT_PHASE_CHANGED, { phase: 'PLAYING' }); this.sound.play('bgm_action', { volume: 0.3, loop: true }); }
            }, loop: true,
        });
        this.time.addEvent({ delay: 1000, callback: () => { this.missionTime++; }, callbackScope: this, loop: true });
    }

    spawnEnemies(count: number) {
        for (let i = 0; i < count; i++) {
            let ex: number, ey: number;
            do { ex = Phaser.Math.Between(100, WORLD_W - 100); ey = Phaser.Math.Between(100, WORLD_H - 100); }
            while (Phaser.Math.Distance.Between(ex, ey, this.player.x, this.player.y) < 300);

            const enemy = this.enemies.create(ex, ey, 'enemy') as Phaser.Physics.Arcade.Sprite;
            enemy.setData('hp', 50); enemy.setData('state', 'patrol');
            enemy.setData('patrolAngle', Math.random() * Math.PI * 2);
            enemy.setData('alertTimer', 0); enemy.setData('flankTarget', null);
            const eBody = enemy.body;
            if (eBody instanceof Phaser.Physics.Arcade.Body) {
                eBody.setCollideWorldBounds(true);
                eBody.setSize(20, 20);
            }
            enemy.setDepth(8);
        }
    }

    screenShake() { this.cameras.main.shake(150, 0.005); }

    update(time: number, delta: number) {
        if (this.phase !== 'PLAYING' || this.paused || this.missionComplete) return;
        const dt = delta / 1000;

        let vx = 0, vy = 0;
        const speed = 200;
        if (this.joystickActive) { vx = this.joystickDir.x * speed; vy = this.joystickDir.y * speed; }
        else {
            if (this.keys.W.isDown || this.keys.ARROW_UP.isDown) vy -= speed;
            if (this.keys.S.isDown || this.keys.ARROW_DOWN.isDown) vy += speed;
            if (this.keys.A.isDown || this.keys.ARROW_LEFT.isDown) vx -= speed;
            if (this.keys.D.isDown || this.keys.ARROW_RIGHT.isDown) vx += speed;
        }
        if (vx !== 0 && vy !== 0) { const len = Math.sqrt(vx * vx + vy * vy); vx = (vx / len) * speed; vy = (vy / len) * speed; }
        setBodyVel(this.player, vx, vy);

        if (this.aimActive) this.player.setRotation(this.aimAngle);

        if (this.shootActive && !this.reloading && this.ammoInMag > 0 && time - this.lastFire > this.currentWeapon.fireRate) { this.fireBullet(); this.lastFire = time; }
        if (this.keys.R.isDown && !this.reloading && this.ammoInMag < this.currentWeapon.magSize && this.reserveAmmo > 0) this.startReload();
        if (this.keys.G.isDown && this.grenades > 0) { this.throwGrenade(); this.keys.G.isDown = false; }
        if (this.keys['1'].isDown) this.switchWeapon('pistol');
        if (this.keys['2'].isDown) this.switchWeapon('ak47');
        if (this.keys['3'].isDown) this.switchWeapon('vector');

        this.bullets.getChildren().forEach((bullet: Phaser.GameObjects.GameObject) => {
            if (bullet instanceof Phaser.GameObjects.Sprite && bullet.active) {
                const bBody = bullet.body;
                if (bBody && bBody instanceof Phaser.Physics.Arcade.Body) {
                    bullet.rotation = Math.atan2(bBody.velocity.x, bBody.velocity.y);
                }
            }
        });

        this.enemies.getChildren().forEach((enemy: Phaser.GameObjects.GameObject) => {
            if (!(enemy instanceof Phaser.GameObjects.Sprite) || !enemy.active) return;
            this.updateEnemyAI(enemy, time, dt);
        });

        this.checkObjectives();

        if (this.vipNPC && this.vipNPC.active) {
            const dx = this.player.x - this.vipNPC.x, dy = this.player.y - this.vipNPC.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 60) setBodyVel(this.vipNPC, (dx / dist) * 120, (dy / dist) * 120);
            else setBodyVel(this.vipNPC, 0, 0);
            this.vipNPC.setRotation(Math.atan2(dy, dx));
        }

        if (this.shootActive && time - this.lastFire < 80) {
            this.muzzleFlash.setPosition(this.player.x + Math.cos(this.aimAngle) * 16, this.player.y + Math.sin(this.aimAngle) * 16).setAlpha(0.8).setVisible(true);
        } else { this.muzzleFlash.setAlpha(0).setVisible(false); }

        this.drawMinimap();
    }

    fireBullet() {
        this.ammoInMag--; this.shotsFired++;
        const spread = (Math.random() - 0.5) * this.currentWeapon.spread;
        const angle = this.aimAngle + spread;
        const bx = this.player.x + Math.cos(angle) * 16;
        const by = this.player.y + Math.sin(angle) * 16;
        const bullet = this.bullets.create(bx, by, 'bullet') as Phaser.Physics.Arcade.Sprite;
        setBodyVel(bullet, Math.cos(angle) * 600, Math.sin(angle) * 600);
        bullet.setData('damage', this.currentWeapon.damage);
        bullet.setDepth(15);

        const brass = this.add.sprite(bx, by, 'brass').setDepth(12);
        this.tweens.add({ targets: brass, x: bx + (Math.random() - 0.5) * 30, y: by + (Math.random() - 0.5) * 30, alpha: 0, duration: 400, onComplete: () => brass.destroy() });
        this.sound.play('sfx_jump', { volume: 0.2 });
        if (this.ammoInMag <= 0 && this.reserveAmmo > 0) this.startReload();
    }

    startReload() {
        if (this.reloading || this.ammoInMag >= this.currentWeapon.magSize || this.reserveAmmo <= 0) return;
        this.reloading = true;
        this.time.delayedCall(this.currentWeapon.reloadTime, () => {
            const needed = this.currentWeapon.magSize - this.ammoInMag;
            const available = Math.min(needed, this.reserveAmmo);
            this.ammoInMag += available; this.reserveAmmo -= available; this.reloading = false;
        });
    }

    switchWeapon(id: WeaponId) { const w = WEAPONS[id]; if (w) { this.currentWeapon = w; this.ammoInMag = w.magSize; this.reloading = false; } }

    throwGrenade() {
        if (this.grenades <= 0) return;
        this.grenades--;
        const gx = this.player.x + Math.cos(this.aimAngle) * 30;
        const gy = this.player.y + Math.sin(this.aimAngle) * 30;
        const grenade = this.add.sprite(gx, gy, 'grenade').setDepth(12);
        const tx = this.player.x + Math.cos(this.aimAngle) * 200;
        const ty = this.player.y + Math.sin(this.aimAngle) * 200;
        this.tweens.add({ targets: grenade, x: tx, y: ty, duration: 600, ease: 'Quad.easeOut', onComplete: () => { grenade.destroy(); this.explodeGrenade(tx, ty); } });
    }

    explodeGrenade(x: number, y: number) {
        this.sound.play('sfx_explosion', { volume: 0.6 });
        this.screenShake();
        this.flashbangActive = true;
        this.cameras.main.flash(200, 255, 255, 255);
        this.time.delayedCall(300, () => { this.flashbangActive = false; });

        const explosion = this.add.sprite(x, y, 'explosion').setScale(0).setDepth(20);
        this.tweens.add({ targets: explosion, scale: 2, alpha: 0, duration: 400, onComplete: () => explosion.destroy() });

        this.enemies.getChildren().forEach((enemy: Phaser.GameObjects.GameObject) => {
            if (!(enemy instanceof Phaser.GameObjects.Sprite) || !enemy.active) return;
            const dist = Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y);
            if (dist < 120) {
                const dmg = Math.floor(80 * (1 - dist / 120));
                enemy.setData('hp', enemy.getData('hp') - dmg);
                if (enemy.getData('hp') <= 0) this.killEnemy(enemy);
            }
        });

        // Smoke particles — disabled (Phaser 4 API incompatibility)
        this.smokeMgr = null as any;
    }

    killEnemy(enemy: Phaser.GameObjects.Sprite) { this.kills++; this.missionScore += 100; this.spawnImpactParticles(enemy.x, enemy.y, 0xff0000); enemy.destroy(); }

    updateEnemyAI(enemy: Phaser.GameObjects.Sprite, time: number, dt: number) {
        const state = enemy.getData('state') as string;
        const hp = enemy.getData('hp') as number;
        const patrolAngle = enemy.getData('patrolAngle') as number;
        const alertTimer = enemy.getData('alertTimer') as number;
        const distToPlayer = Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y);

        const angleToPlayer = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x);
        let angleDiff = Math.abs(((angleToPlayer - enemy.rotation + Math.PI) % (Math.PI * 2)) - Math.PI);
        const inVisionCone = angleDiff < Math.PI / 4 && distToPlayer < 350;

        let hasLOS = true;
        this.coverObjects.getChildren().forEach((wall: Phaser.GameObjects.GameObject) => {
            if (!(wall instanceof Phaser.GameObjects.Sprite)) return;
            if (Phaser.Math.Distance.Between(wall.x, wall.y, (enemy.x + this.player.x) / 2, (enemy.y + this.player.y) / 2) < 20) hasLOS = false;
        });

        if (inVisionCone && hasLOS && distToPlayer < 350) { enemy.setData('state', 'engage'); enemy.setData('alertTimer', 5000); }

        switch (state) {
            case 'patrol':
                setBodyVel(enemy, Math.cos(patrolAngle) * 60, Math.sin(patrolAngle) * 60);
                enemy.setRotation(patrolAngle);
                if (time > (enemy.getData('patrolChange') as number) || 0) {
                    enemy.setData('patrolAngle', Math.random() * Math.PI * 2);
                    enemy.setData('patrolChange', time + Phaser.Math.Between(2000, 5000));
                }
                break;
            case 'investigate':
                if (alertTimer > 0) {
                    enemy.setData('alertTimer', alertTimer - dt * 1000);
                    const tx = (enemy.getData('investigateX') as number) ?? this.player.x;
                    const ty = (enemy.getData('investigateY') as number) ?? this.player.y;
                    const edx = tx - enemy.x, edy = ty - enemy.y, ed = Math.sqrt(edx * edx + edy * edy);
                    if (ed > 10) setBodyVel(enemy, (edx / ed) * 100, (edy / ed) * 100);
                    enemy.setRotation(Math.atan2(edy, edx));
                } else { enemy.setData('state', 'patrol'); }
                break;
            case 'engage':
                if (distToPlayer > 200) setBodyVel(enemy, ((this.player.x - enemy.x) / distToPlayer) * 100, ((this.player.y - enemy.y) / distToPlayer) * 100);
                else if (distToPlayer < 100) setBodyVel(enemy, ((enemy.x - this.player.x) / distToPlayer) * 80, ((enemy.y - this.player.y) / distToPlayer) * 80);
                else { const sa = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x) + Math.PI / 2 * Math.sin(time / 1000); setBodyVel(enemy, Math.cos(sa) * 80, Math.sin(sa) * 80); }
                enemy.setRotation(Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x));
                if (hasLOS && distToPlayer < 300 && time - (enemy.getData('lastShot') as number || 0) > 1500) {
                    enemy.setData('lastShot', time);
                    const ba = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x) + (Math.random() - 0.5) * 0.2;
                    const eb = this.bullets.create(enemy.x, enemy.y, 'bullet') as Phaser.Physics.Arcade.Sprite;
                    setBodyVel(eb, Math.cos(ba) * 400, Math.sin(ba) * 400);
                    eb.setData('damage', 10); eb.setData('fromEnemy', true); eb.setTint(0xff4444);
                }
                break;
            case 'flank':
                const ft = enemy.getData('flankTarget') as { x: number; y: number } | null;
                if (ft) {
                    const fdx = ft.x - enemy.x, fdy = ft.y - enemy.y, fd = Math.sqrt(fdx * fdx + fdy * fdy);
                    if (fd > 50) { setBodyVel(enemy, (fdx / fd) * 120, (fdy / fd) * 120); enemy.setRotation(Math.atan2(fdy, fdx)); }
                    else { enemy.setData('state', 'engage'); }
                } else { enemy.setData('state', 'patrol'); }
                break;
        }

        if (hp < 20 && state === 'engage') {
            let nd = Infinity, ncX = 0, ncY = 0, foundCover = false;
            this.coverObjects.getChildren().forEach((w: Phaser.GameObjects.GameObject) => {
                if (!(w instanceof Phaser.GameObjects.Sprite)) return;
                const d = Phaser.Math.Distance.Between(w.x, w.y, enemy.x, enemy.y);
                if (d < nd) { nd = d; ncX = w.x; ncY = w.y; foundCover = true; }
            });
            if (foundCover && nd < 200) { enemy.setData('flankTarget', { x: ncX, y: ncY }); enemy.setData('state', 'flank'); }
        }

        if (state === 'engage' && distToPlayer < 500) {
            this.enemies.getChildren().forEach((other: Phaser.GameObjects.GameObject) => {
                if (!(other instanceof Phaser.GameObjects.Sprite) || other === enemy || !other.active) return;
                if (Phaser.Math.Distance.Between(other.x, other.y, this.player.x, this.player.y) < 500 && other.getData('state') === 'patrol') {
                    other.setData('state', 'investigate'); other.setData('investigateX', this.player.x); other.setData('investigateY', this.player.y);
                }
            });
        }
    }

    checkObjectives() {
        if (this.missionType === 'hostage_rescue') {
            for (let i = 0; i < this.hostObjectives.length; i++) {
                const h = this.hostObjectives[i];
                if (!h || !h.active) continue;
                if (Phaser.Math.Distance.Between(this.player.x, this.player.y, h.x, h.y) < 40) {
                    h.destroy(); this.objectivesDone++; this.sound.play('sfx_collect', { volume: 0.4 }); this.missionScore += 200;
                }
            }
            if (this.objectivesDone >= 3 && Phaser.Math.Distance.Between(this.player.x, this.player.y, WORLD_W - 150, 150) < 60) this.completeMission(true);
        }
        if (this.missionType === 'intel_extraction') {
            for (let i = 0; i < this.intelTerminals.length; i++) {
                const t = this.intelTerminals[i];
                if (!t || !t.active) continue;
                if (Phaser.Math.Distance.Between(this.player.x, this.player.y, t.x, t.y) < 40) {
                    t.destroy(); this.objectivesDone++; this.sound.play('sfx_collect', { volume: 0.4 }); this.missionScore += 300;
                }
            }
            if (this.objectivesDone >= 3 && Phaser.Math.Distance.Between(this.player.x, this.player.y, WORLD_W / 2, WORLD_H - 100) < 60) this.completeMission(true);
        }
        if (this.missionType === 'vip_escort' && this.vipNPC && this.vipNPC.active) {
            if (Phaser.Math.Distance.Between(this.vipNPC.x, this.vipNPC.y, WORLD_W - 150, 150) < 60) this.completeMission(true);
        }

        this.bullets.getChildren().forEach((bullet: Phaser.GameObjects.GameObject) => {
            if (!(bullet instanceof Phaser.GameObjects.Sprite) || !bullet.active || bullet.getData('fromEnemy')) return;
            this.enemies.getChildren().forEach((enemy: Phaser.GameObjects.GameObject) => {
                if (!(enemy instanceof Phaser.GameObjects.Sprite) || !enemy.active) return;
                if (Phaser.Math.Distance.Between(bullet.x, bullet.y, enemy.x, enemy.y) < 16) {
                    enemy.setData('hp', enemy.getData('hp') as number - (bullet.getData('damage') as number));
                    this.shotsHit++; this.missionScore += 10; this.spawnImpactParticles(enemy.x, enemy.y, 0xff0000);
                    bullet.destroy();
                    if (enemy.getData('hp') <= 0) this.killEnemy(enemy);
                }
            });
        });

        this.bullets.getChildren().forEach((bullet: Phaser.GameObjects.GameObject) => {
            if (!(bullet instanceof Phaser.GameObjects.Sprite) || !bullet.active || !bullet.getData('fromEnemy')) return;
            if (Phaser.Math.Distance.Between(bullet.x, bullet.y, this.player.x, this.player.y) < 14) {
                this.hp -= bullet.getData('damage') as number;
                this.screenShake(); this.spawnImpactParticles(this.player.x, this.player.y, 0xff0000);
                bullet.destroy();
                if (this.hp <= 0) this.completeMission(false);
            }
        });
    }

    drawMinimap() {
        this.minimap.clear();
        const mw = 100, mh = 100, mx = GAME_WIDTH - 120, my = GAME_HEIGHT - 100;
        const sx = mw / WORLD_W, sy = mh / WORLD_H;
        this.minimap.fillStyle(0x000000, 0.6); this.minimap.fillRoundedRect(mx, my, mw, mh, 6);
        this.minimap.lineStyle(1, 0x008751, 0.5); this.minimap.strokeRoundedRect(mx, my, mw, mh, 6);
        this.minimap.fillStyle(0x00ff00, 1); this.minimap.fillCircle(mx + this.player.x * sx, my + this.player.y * sy, 3);
        this.enemies.getChildren().forEach((e: Phaser.GameObjects.GameObject) => {
            if (!(e instanceof Phaser.GameObjects.Sprite) || !e.active) return;
            this.minimap.fillStyle(0xff0000, 1); this.minimap.fillCircle(mx + e.x * sx, my + e.y * sy, 2);
        });
        for (let i = 0; i < this.hostObjectives.length; i++) {
            const h = this.hostObjectives[i];
            if (h && h.active) { this.minimap.fillStyle(0x38bdf8, 1); this.minimap.fillCircle(mx + h.x * sx, my + h.y * sy, 2); }
        }
        for (let i = 0; i < this.intelTerminals.length; i++) {
            const t = this.intelTerminals[i];
            if (t && t.active) { this.minimap.fillStyle(0x38bdf8, 1); this.minimap.fillCircle(mx + t.x * sx, my + t.y * sy, 2); }
        }
        if (this.vipNPC && this.vipNPC.active) { this.minimap.fillStyle(0xa855f7, 1); this.minimap.fillCircle(mx + this.vipNPC.x * sx, my + this.vipNPC.y * sy, 2); }
        if (this.extractionZone) { this.minimap.fillStyle(0x00ff00, 0.5); this.minimap.fillCircle(mx + this.extractionZone.x * sx, my + this.extractionZone.y * sy, 4); }
    }

    updateHUD() {
        if (this.phase !== 'PLAYING') return;
        const accuracy = this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;
        EventBus.emit(EVT_HUD_UPDATED, {
            hp: Math.max(0, this.hp), maxHp: this.maxHp, armor: this.armor, maxArmor: this.maxArmor,
            ammo: this.ammoInMag, maxAmmo: this.currentWeapon.magSize, totalAmmo: this.reserveAmmo,
            weaponName: this.currentWeapon.name, grenades: this.grenades, missionType: this.missionType,
            objectivesDone: this.objectivesDone, objectivesTotal: this.objectivesTotal,
            timeElapsed: this.missionTime, score: this.missionScore, kills: this.kills, accuracy, miniMapData: '',
        });
    }

    completeMission(victory: boolean) {
        if (this.missionComplete) return;
        this.missionComplete = true; this.sound.stopAll();
        const accuracy = this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;
        const xpGain = victory ? 200 + this.kills * 50 + Math.max(0, 300 - this.missionTime) : 50;
        const reward = victory ? 500 + this.kills * 25 : 100;
        EventBus.emit(EVT_MISSION_COMPLETED, {
            victory, time: this.missionTime, score: this.missionScore, kills: this.kills, accuracy,
            rankXp: xpGain, rewards: reward, missionType: this.missionType, rankTier: getRankTier(xpGain),
        });
        EventBus.emit(EVT_PHASE_CHANGED, { phase: 'FINISHED' });
    }

    restartMission() { this.sound.stopAll(); this.scene.restart(); }

    handlePause(data: { paused: boolean }) {
        this.paused = data.paused;
        if (this.paused) { EventBus.emit(EVT_PHASE_CHANGED, { phase: 'PAUSED' }); this.sound.pauseAll(); }
        else { EventBus.emit(EVT_PHASE_CHANGED, { phase: 'PLAYING' }); this.sound.resumeAll(); }
    }

    shutdown() {
        EventBus.off(EVT_START_MISSION, this.handleStartMission, this);
        EventBus.off(EVT_RESTART_MISSION, this.restartMission, this);
        EventBus.off(EVT_PAUSE_GAME, this.handlePause, this);
        EventBus.off(EVT_PLAYER_SHOOT, undefined, this);
        EventBus.off(EVT_PLAYER_RELOAD, undefined, this);
        EventBus.off(EVT_PLAYER_GRENADE, undefined, this);
        EventBus.off(EVT_PLAYER_JOYSTICK, undefined, this);
        EventBus.off(EVT_PLAYER_AIM, undefined, this);
        this.time.removeAllEvents(); this.tweens.killAll();
        this.input.keyboard?.removeAllListeners(); this.sound.stopAll();
    }
}

export default StartGame;