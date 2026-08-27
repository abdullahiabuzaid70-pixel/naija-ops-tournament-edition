import { useLayoutEffect, useRef, useState, useEffect, useCallback } from 'react';
import StartGame, { EventBus, GamePhase, MissionType, WeaponId, CamoSkin, LeaderboardEntry } from './game/main';
import { toast } from 'sonner';

export interface IRefPhaserGame {
  game: Phaser.Game | null;
  scene: Phaser.Scene | null;
}

const RANK_TIERS = [
  { name: 'Bronze Operative', minXp: 0 },
  { name: 'Silver Commando', minXp: 500 },
  { name: 'Gold Vanguard', minXp: 1500 },
  { name: 'Platinum Ghost', minXp: 3500 },
  { name: 'Diamond Striker', minXp: 6500 },
  { name: 'Naija Legend', minXp: 10000 },
] as const;

function getRankTier(xp: number) {
  let tier: string = RANK_TIERS[0].name;
  for (const t of RANK_TIERS) { if (xp >= t.minXp) tier = t.name; }
  return tier;
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/* ─── Icon helpers (inline SVG) ─── */
const Icons = {
  Play: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M8 5v14l11-7L8 5z" fill="#fff"/></svg>,
  Trophy: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M7 4V2h10v2h3v5c0 1.66-1.34 3-3 3h-.41a8.02 8.02 0 01-2.19 3.12l.6 2.4H9l.6-2.4A8.02 8.02 0 017.41 12H7C5.34 12 4 10.66 4 9V4h3zm0 2H6v3c0 .55.45 1 1 1h1V6zm10 4c.55 0 1-.45 1-1V6h-1v4zM9 18h6l-.5 2h-5L9 18z" fill="#fbbf24"/></svg>,
  Shield: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M12 2L4 5.5v6c0 5.25 3.75 10.1 8 11.5 4.25-1.4 8-6.25 8-11.5v-6L12 2z" fill="#38bdf8"/></svg>,
  Crosshair: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="#ef4444" strokeWidth="2"/><line x1="12" y1="2" x2="12" y2="6" stroke="#ef4444" strokeWidth="2"/><line x1="12" y1="18" x2="12" y2="22" stroke="#ef4444" strokeWidth="2"/><line x1="2" y1="12" x2="6" y2="12" stroke="#ef4444" strokeWidth="2"/><line x1="18" y1="12" x2="22" y2="12" stroke="#ef4444" strokeWidth="2"/></svg>,
  Target: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#f59e0b" strokeWidth="2"/><circle cx="12" cy="12" r="6" stroke="#f59e0b" strokeWidth="2"/><circle cx="12" cy="12" r="2" fill="#f59e0b"/></svg>,
  User: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="4" fill="#a855f7"/><path d="M4 20c0-4 4-7 8-7s8 3 8 7" stroke="#a855f7" strokeWidth="2" fill="none"/></svg>,
  Book: () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2" stroke="#52b788" strokeWidth="2" fill="none"/><line x1="8" y1="7" x2="16" y2="7" stroke="#52b788" strokeWidth="2"/><line x1="8" y1="11" x2="16" y2="11" stroke="#52b788" strokeWidth="2"/></svg>,
  Clock: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#f59e0b" strokeWidth="2"/><polyline points="12,6 12,12 16,14" stroke="#f59e0b" strokeWidth="2" fill="none"/></svg>,
  Skull: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="10" r="7" stroke="#ef4444" strokeWidth="2" fill="none"/><circle cx="9" cy="9" r="1.5" fill="#ef4444"/><circle cx="15" cy="9" r="1.5" fill="#ef4444"/><path d="M10 14v3M12 14v3M14 14v3" stroke="#ef4444" strokeWidth="1.5"/></svg>,
  Zap: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><polygon points="13,2 4,14 11,14 10,22 20,10 13,10" fill="#f59e0b"/></svg>,
  Flag: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 2v20M4 4h13l-3 4 3 4H4" stroke="#008751" strokeWidth="2" fill="none"/></svg>,
  Rotate: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M1 4v6h6M23 20v-6h-6" stroke="#fff" strokeWidth="2"/><path d="M20.49 9A9 9 0 005.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 013.51 15" stroke="#fff" strokeWidth="2" fill="none"/></svg>,
  ChevronLeft: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><polyline points="15,18 9,12 15,6" stroke="#fff" strokeWidth="2" fill="none"/></svg>,
  ChevronRight: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><polyline points="9,6 15,12 9,18" stroke="#fff" strokeWidth="2" fill="none"/></svg>,
  Star: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="#fbbf24"><polygon points="12,2 15,9 22,9 17,14 18,21 12,17 6,21 7,14 2,9 9,9"/></svg>,
  Copy: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="12" height="12" rx="2" stroke="#fff" strokeWidth="2" fill="none"/><path d="M5 15V5a2 2 0 012-2h10" stroke="#fff" strokeWidth="2" fill="none"/></svg>,
};

type ModeKey = 'tournament' | 'daily' | 'mission' | 'armory' | 'leaderboard' | 'tutorial' | 'menu';

/* ─── Main App ─── */
function App() {
  const phaserRef = useRef<IRefPhaserGame | null>(null);
  const [phase, setPhase] = useState<GamePhase>('BOOT');
  const [hud, setHud] = useState({
    hp: 100, maxHp: 100, armor: 0, maxArmor: 0, ammo: 12, maxAmmo: 12, totalAmmo: 60,
    weaponName: 'Pistol', grenades: 2, missionType: '' as string, objectivesDone: 0, objectivesTotal: 0,
    timeElapsed: 0, score: 0, kills: 0, accuracy: 0, miniMapData: '',
  });
  const [missionResult, setMissionResult] = useState<{
    victory: boolean; time: number; score: number; kills: number; accuracy: number;
    rankXp: number; rewards: number; missionType: string; rankTier: string;
  } | null>(null);
  const [playerStats, setPlayerStats] = useState(() => {
    try {
      const saved = localStorage.getItem('naija_ops_stats');
      return saved ? JSON.parse(saved) : { xp: 0, naira: 0, wins: 0, bestTimes: {} };
    } catch { return { xp: 0, naira: 0, wins: 0, bestTimes: {} as Record<string, number> }; }
  });
  const [selectedMode, setSelectedMode] = useState<ModeKey>('tournament');
  const [selectedMission, setSelectedMission] = useState<MissionType>('hostage_rescue');
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('pistol');
  const [selectedCamo, setSelectedCamo] = useState<CamoSkin>('jungle');
  const [showArmory, setShowArmory] = useState(false);
  const [armoryTab, setArmoryTab] = useState<'weapons' | 'skins' | 'upgrades'>('weapons');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [countdownNum, setCountdownNum] = useState(3);
  const [showPause, setShowPause] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Load leaderboard on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('naija_ops_leaderboard');
      if (saved) setLeaderboardEntries(JSON.parse(saved));
    } catch { /* ignore */ }
  }, []);

  // Save player stats whenever they change
  useEffect(() => {
    localStorage.setItem('naija_ops_stats', JSON.stringify(playerStats));
  }, [playerStats]);

  // EventBus subscriptions
  useEffect(() => {
    const onPhase = (data: { phase: GamePhase; data?: any }) => {
      setPhase(data.phase);
      if (data.data?.countdown !== undefined) setCountdownNum(data.data.countdown);
    };
    const onHud = (d: typeof hud) => setHud(d);
    const onMissionComplete = (d: typeof missionResult) => {
      setMissionResult(d);
      if (d) {
        setPlayerStats((prev: typeof playerStats) => {
          const newStats = { ...prev, xp: prev.xp + d.rankXp, naira: prev.naira + d.rewards };
          if (d.victory && (!newStats.bestTimes[d.missionType] || d.time < newStats.bestTimes[d.missionType])) {
            newStats.bestTimes = { ...newStats.bestTimes, [d.missionType]: d.time };
          }
          if (d.victory) newStats.wins++;
          return newStats;
        });
        const entry: LeaderboardEntry = {
          name: 'Operator',
          score: d.score,
          date: new Date().toISOString(),
        };
        setLeaderboardEntries((prev: LeaderboardEntry[]) => {
          const updated = [...prev, entry].sort((a, b) => b.score - a.score).slice(0, 100);
          localStorage.setItem('naija_ops_leaderboard', JSON.stringify(updated));
          return updated;
        });
      }
    };
    EventBus.on('phase-changed', onPhase);
    EventBus.on('hud-updated', onHud);
    EventBus.on('mission-completed', onMissionComplete);
    return () => {
      EventBus.off('phase-changed', onPhase);
      EventBus.off('hud-updated', onHud);
      EventBus.off('mission-completed', onMissionComplete);
    };
  }, []);

  // Mount Phaser
  useLayoutEffect(() => {
    StartGame('game-container');
    return () => { phaserRef.current?.game?.destroy(true); };
  }, []);

  const startMission = useCallback((mode: string, missionType: string, camo: string, weaponId: string, isDaily?: boolean) => {
    EventBus.emit('start-mission', { mode, missionType, camo, weaponId, isDaily });
  }, []);

  const restartMission = useCallback(() => {
    EventBus.emit('restart-mission');
    setMissionResult(null);
    setShowPause(false);
  }, []);

  const togglePause = useCallback(() => {
    EventBus.emit('pause-game', { paused: !showPause });
    setShowPause(p => !p);
  }, [showPause]);

  const handleMenuAction = (action: string) => {
    switch (action) {
      case 'play':
        setSelectedMode('tournament');
        break;
      case 'tournament':
        setSelectedMode('tournament');
        break;
      case 'daily':
        setSelectedMode('daily');
        break;
      case 'missions':
        setSelectedMode('mission');
        break;
      case 'armory':
        setSelectedMode('armory');
        setShowArmory(true);
        break;
      case 'leaderboard':
        setSelectedMode('leaderboard');
        setShowLeaderboard(true);
        break;
      case 'tutorial':
        setSelectedMode('tutorial');
        setShowTutorial(true);
        break;
      case 'back':
        setShowArmory(false);
        setShowLeaderboard(false);
        setSelectedMode('menu');
        break;
      case 'retry':
        restartMission();
        break;
      case 'menu':
        setPhase('MENU');
        setMissionResult(null);
        break;
      case 'next_stage':
        restartMission();
        break;
      case 'share':
        if (missionResult) {
          const text = `🎖️ Naija Ops Tournament
${missionResult.missionType.toUpperCase()} ${missionResult.victory ? '✓ VICTORY' : '✗ FAILED'}
⏱ Time: ${formatTime(missionResult.time)} | Score: ${missionResult.score}
💀 Kills: ${missionResult.kills} | Accuracy: ${missionResult.accuracy}%
🏆 Rank: ${missionResult.rankTier}`;
          navigator.clipboard.writeText(text).then(() => {
            setShareCopied(true);
            setTimeout(() => setShareCopied(false), 2000);
          }).catch(() => toast.error('Failed to copy'));
        }
        break;
    }
  };

  /* ─── RENDER HELPERS ─── */
  const renderOverlay = (bg = 'rgba(0,0,0,0.85)', children: React.ReactNode) => (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, background: bg }}>
      {children}
    </div>
  );

  const buttonStyle = (primary = false): React.CSSProperties => ({
    padding: '12px 28px', fontSize: 16, fontWeight: 700, border: primary ? 'none' : '2px solid rgba(255,255,255,0.3)',
    borderRadius: 8, cursor: 'pointer', background: primary ? 'linear-gradient(135deg, #008751, #1b4332)' : 'rgba(255,255,255,0.1)',
    color: '#fff', transition: 'all 0.2s', minWidth: 140, letterSpacing: 1,
  });

  const cardStyle: React.CSSProperties = {
    background: 'rgba(11,15,18,0.95)', border: '1px solid rgba(0,135,81,0.4)', borderRadius: 12, padding: 24, maxWidth: 500, width: '90%',
  };

  /* ─── BOOT SCREEN ─── */
  if (phase === 'BOOT') {
    return (
      <div style={{ width: '100vw', height: '100vh', background: '#0b0f12', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: "'Segoe UI', sans-serif" }}>
        <div style={{ fontSize: 48, fontWeight: 900, color: '#008751', letterSpacing: 4, marginBottom: 8 }}>NAIJA OPS</div>
        <div style={{ fontSize: 14, color: '#52b788', letterSpacing: 6, marginBottom: 32 }}>TOURNAMENT EDITION</div>
        <div style={{ width: 200, height: 4, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ width: '100%', height: '100%', background: 'linear-gradient(90deg, #008751, #52b788)', animation: 'loading 1.5s ease-in-out infinite' }} />
        </div>
        <style>{`@keyframes loading { 0%,100%{opacity:0.3} 50%{opacity:1} }`}</style>
      </div>
    );
  }

  /* ─── COUNTDOWN ─── */
  if (phase === 'COUNTDOWN') {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.7)',
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: '#52b788', letterSpacing: 4, marginBottom: 16 }}>TACTICAL DROP INITIATED</div>
            <div style={{ fontSize: 120, fontWeight: 900, color: countdownNum > 0 ? '#f59e0b' : '#00ff00', lineHeight: 1 }}>{countdownNum > 0 ? countdownNum : 'GO!'}</div>
            <div style={{ fontSize: 16, color: '#aaa', marginTop: 16 }}>Get Ready, Operator</div>
          </div>
        )}
      </div>
    );
  }

  /* ─── PAUSED ─── */
  if (phase === 'PAUSED') {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.8)',
          <div style={cardStyle}>
            <h2 style={{ color: '#008751', margin: '0 0 8px', fontSize: 28 }}>MISSION PAUSED</h2>
            <div style={{ color: '#aaa', marginBottom: 24, fontSize: 14 }}>
              ⏱ {formatTime(hud.timeElapsed)} &nbsp;|&nbsp; 💀 {hud.kills} Kills &nbsp;|&nbsp; 🎯 {hud.accuracy}% Acc
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button style={buttonStyle(true)} onClick={() => { togglePause(); EventBus.emit('pause-game', { paused: false }); }}>▶ Resume Mission</button>
              <button style={buttonStyle()} onClick={() => { handleMenuAction('menu'); }}>✕ Abandon Mission</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ─── FINISHED (Victory / Failed) ─── */
  if (phase === 'FINISHED' && missionResult) {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.85)',
          <div style={{ ...cardStyle, textAlign: 'center', borderColor: missionResult.victory ? '#008751' : '#ef4444' }}>
            <div style={{ fontSize: 48, marginBottom: 8 }}>{missionResult.victory ? '🎖️' : '💀'}</div>
            <h2 style={{ color: missionResult.victory ? '#008751' : '#ef4444', margin: '0 0 4px', fontSize: 32 }}>
              {missionResult.victory ? 'MISSION COMPLETE' : 'MISSION FAILED'}
            </h2>
            <div style={{ color: '#52b788', fontSize: 14, marginBottom: 20 }}>{missionResult.missionType.toUpperCase()}</div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20, textAlign: 'left' }}>
              {[
                ['⏱ Time', formatTime(missionResult.time)],
                ['💀 Kills', String(missionResult.kills)],
                ['🎯 Accuracy', `${missionResult.accuracy}%`],
                ['⭐ Score', String(missionResult.score)],
                ['🏆 Rank XP', `+${missionResult.rankXp}`],
                ['💰 Reward', `₦${missionResult.rewards.toLocaleString()}`],
              ].map(([label, val]) => (
                <div key={label} style={{ background: 'rgba(255,255,255,0.05)', padding: '8px 12px', borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#888' }}>{label}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{val}</div>
                </div>
              ))}
            </div>

            <div style={{ background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 8, padding: 12, marginBottom: 20 }}>
              <div style={{ fontSize: 12, color: '#fbbf24' }}>NEW RANK ACHIEVED</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#fbbf24' }}>{missionResult.rankTier}</div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button style={buttonStyle(true)} onClick={() => handleMenuAction('retry')}>↻ Retry</button>
              <button style={buttonStyle()} onClick={() => handleMenuAction('next_stage')}>→ Next Stage</button>
              <button style={buttonStyle()} onClick={() => handleMenuAction('share')}><Icons.Copy /> {shareCopied ? 'Copied!' : 'Share'}</button>
              <button style={buttonStyle()} onClick={() => handleMenuAction('menu')}>☰ Menu</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ─── LEADERBOARD ─── */
  if (showLeaderboard) {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.9)',
          <div style={{ ...cardStyle, maxHeight: '80vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ color: '#fbbf24', margin: 0, fontSize: 24 }}>🏆 TOURNAMENT STANDINGS</h2>
              <button style={{ ...buttonStyle(), padding: '8px 16px', minWidth: 'auto' }} onClick={() => handleMenuAction('back')}>← Back</button>
            </div>
            {leaderboardEntries.length === 0 ? (
              <div style={{ color: '#888', textAlign: 'center', padding: 40 }}>No entries yet. Complete a mission to appear!</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid rgba(0,135,81,0.4)' }}>
                    <th style={{ color: '#888', padding: '8px', textAlign: 'left' }}>#</th>
                    <th style={{ color: '#888', padding: '8px', textAlign: 'left' }}>Operator</th>
                    <th style={{ color: '#888', padding: '8px', textAlign: 'right' }}>Score</th>
                    <th style={{ color: '#888', padding: '8px', textAlign: 'right' }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboardEntries.map((entry, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td style={{ padding: '8px', color: i < 3 ? '#fbbf24' : '#888', fontWeight: 700 }}>
                        {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                      </td>
                      <td style={{ padding: '8px', color: '#fff' }}>{entry.name}</td>
                      <td style={{ padding: '8px', color: '#f59e0b', textAlign: 'right', fontWeight: 700 }}>{entry.score.toLocaleString()}</td>
                      <td style={{ padding: '8px', color: '#666', textAlign: 'right', fontSize: 12 }}>{new Date(entry.date).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    );
  }

  /* ─── TUTORIAL ─── */
  if (showTutorial) {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.9)',
          <div style={{ ...cardStyle, maxWidth: 600 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ color: '#52b788', margin: 0, fontSize: 24 }}>📖 TACTICAL TRAINING</h2>
              <button style={{ ...buttonStyle(), padding: '8px 16px', minWidth: 'auto' }} onClick={() => handleMenuAction('back')}>← Back</button>
            </div>
            <div style={{ color: '#ccc', lineHeight: 1.8, fontSize: 14 }}>
              <p><strong style={{ color: '#008751' }}>Movement:</strong> WASD / Arrow Keys or Left Virtual Joystick</p>
              <p><strong style={{ color: '#008751' }}>Aim:</strong> Mouse cursor or Right touch area</p>
              <p><strong style={{ color: '#008751' }}>Fire:</strong> Left Click / Space / Fire Button</p>
              <p><strong style={{ color: '#008751' }}>Reload:</strong> R key / Reload Button</p>
              <p><strong style={{ color: '#008751' }}>Grenade:</strong> G key / Grenade Button</p>
              <p><strong style={{ color: '#008751' }}>Weapons:</strong> 1/2/3 keys or Weapon Switch</p>
              <p><strong style={{ color: '#008751' }}>Pause:</strong> ESC / P key</p>
              <hr style={{ borderColor: 'rgba(255,255,255,0.1)', margin: '16px 0' }} />
              <p style={{ color: '#f59e0b' }}>💡 Tip: Take cover behind sandbags and walls. Headshots deal double damage. Use grenades to clear rooms.</p>
            </div>
            <button style={{ ...buttonStyle(true), marginTop: 20, width: '100%' }} onClick={() => { setShowTutorial(false); handleMenuAction('play'); }}>START TRAINING</button>
          </div>
        )}
      </div>
    );
  }

  /* ─── ARMORY ─── */
  if (showArmory) {
    const weapons = [
      { id: 'pistol' as WeaponId, name: 'Tactical 9mm Pistol', dmg: 25, mag: 12, rate: 400, unlock: 'Always', desc: 'Reliable sidearm. Semi-auto.' },
      { id: 'ak47' as WeaponId, name: 'Naija Special AK-47', dmg: 45, mag: 30, rate: 100, unlock: 'Silver Commando', desc: 'Heavy stopping power. Medium range.' },
      { id: 'vector' as WeaponId, name: 'Vector SMG', dmg: 20, mag: 35, rate: 71, unlock: 'Gold Vanguard', desc: 'Rapid fire CQB beast. 850 RPM.' },
      { id: 'sniper' as WeaponId, name: 'DMR-50 Sniper', dmg: 100, mag: 5, rate: 1200, unlock: 'Platinum Ghost', desc: 'High piercing. Laser sight. 1-shot unarmored.' },
    ];
    const skins = [
      { id: 'jungle' as CamoSkin, name: 'Jungle Camo', color: '#2d6a4f', unlock: 'Default' },
      { id: 'seaops' as CamoSkin, name: 'Sea Ops', color: '#1e3a5f', unlock: 'Default' },
      { id: 'desert' as CamoSkin, name: 'Desert Storm', color: '#c4a35a', unlock: 'Gold Vanguard' },
      { id: 'blackout' as CamoSkin, name: 'Special Ops Blackout', color: '#0b0f12', accent: '#52b788', unlock: 'Diamond Striker' },
    ];
    const upgrades = [
      { id: 'damage', name: 'Weapon Damage', level: 0, maxLevel: 5, costPerLevel: 200, desc: '+10% damage per level' },
      { id: 'armor', name: 'Tactical Body Armor', level: 0, maxLevel: 5, baseVal: 50, maxVal: 150, costPerLevel: 150, desc: 'Increase max HP' },
      { id: 'agility', name: 'Sprint Agility', level: 0, maxLevel: 5, costPerLevel: 180, desc: '+5% movement speed' },
      { id: 'grenades', name: 'Grenade Rig', level: 0, maxLevel: 3, costPerLevel: 250, desc: '+1 grenade capacity' },
    ];

    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.9)',
          <div style={{ ...cardStyle, maxWidth: 600 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ color: '#008751', margin: 0, fontSize: 24 }}>⚔️ ARMORY & BARRACKS</h2>
              <div style={{ color: '#f59e0b', fontWeight: 700 }}>₦{playerStats.naira.toLocaleString()}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              {(['weapons', 'skins', 'upgrades'] as const).map(tab => (
                <button key={tab} style={{ ...buttonStyle(), padding: '8px 16px', fontSize: 13, minWidth: 'auto', background: armoryTab === tab ? '#008751' : 'rgba(255,255,255,0.1)' }} onClick={() => setArmoryTab(tab)}>
                  {tab === 'weapons' ? '🔫 Weapons' : tab === 'skins' ? '🎨 Skins' : '⬆ Upgrades'}
                </button>
              ))}
            </div>

            {armoryTab === 'weapons' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {weapons.map(w => (
                  <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: selectedWeapon === w.id ? 'rgba(0,135,81,0.2)' : 'rgba(255,255,255,0.03)', borderRadius: 8, border: selectedWeapon === w.id ? '1px solid #008751' : '1px solid transparent', cursor: 'pointer' }} onClick={() => setSelectedWeapon(w.id)}>
                    <div style={{ width: 40, height: 40, background: '#1e293b', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>🔫</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{w.name}</div>
                      <div style={{ color: '#888', fontSize: 11 }}>{w.desc} | DMG:{w.dmg} | MAG:{w.mag} | Rate:{w.rate}ms</div>
                    </div>
                    <div style={{ color: w.unlock === 'Always' ? '#008751' : '#f59e0b', fontSize: 11 }}>{w.unlock === 'Always' ? 'EQUIPPED' : w.unlock}</div>
                  </div>
                ))}
              </div>
            )}

            {armoryTab === 'skins' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {skins.map(s => (
                  <div key={s.id} style={{ padding: 12, background: selectedCamo === s.id ? 'rgba(0,135,81,0.2)' : 'rgba(255,255,255,0.03)', borderRadius: 8, border: selectedCamo === s.id ? '1px solid #008751' : '1px solid transparent', cursor: 'pointer', textAlign: 'center' }} onClick={() => setSelectedCamo(s.id)}>
                    <div style={{ width: 48, height: 48, margin: '0 auto 8px', background: s.color, borderRadius: 8, border: s.accent ? `2px solid ${s.accent}` : 'none' }} />
                    <div style={{ color: '#fff', fontSize: 13, fontWeight: 600 }}>{s.name}</div>
                    <div style={{ color: '#888', fontSize: 11 }}>{s.unlock}</div>
                  </div>
                ))}
              </div>
            )}

            {armoryTab === 'upgrades' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upgrades.map(u => (
                  <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{u.name}</div>
                      <div style={{ color: '#888', fontSize: 11 }}>{u.desc} (Lv.{u.level}/{u.maxLevel})</div>
                    </div>
                    <button style={{ ...buttonStyle(), padding: '6px 14px', fontSize: 12, minWidth: 'auto' }} disabled={playerStats.naira < u.costPerLevel * (u.level + 1) || u.level >= u.maxLevel} onClick={() => {
                      const cost = u.costPerLevel * (u.level + 1);
                      if (playerStats.naira >= cost && u.level < u.maxLevel) {
                        setPlayerStats((prev: typeof playerStats) => ({ ...prev, naira: prev.naira - cost }));
                      }
                    }}>
                      ₦{u.costPerLevel * (u.level + 1)}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button style={{ ...buttonStyle(true), marginTop: 20, width: '100%' }} onClick={() => { setShowArmory(false); setSelectedMode('menu'); }}>✓ CONFIRM LOADOUT</button>
          </div>
        )}
      </div>
    );
  }

  /* ─── MODE SELECT ─── */
  if (selectedMode === 'mission') {
    return (
      <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative' }}>
        <div id="game-container" style={{ width: '100%', height: '100%' }} />
        {renderOverlay('rgba(0,0,0,0.9)',
          <div style={{ ...cardStyle, textAlign: 'center' }}>
            <h2 style={{ color: '#008751', margin: '0 0 20px', fontSize: 28 }}>SELECT MISSION</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
              {[
                { id: 'hostage_rescue' as MissionType, icon: '👤', title: 'Hostage Rescue', desc: 'Clear insurgents, untie 3 hostages, extract safely' },
                { id: 'intel_extraction' as MissionType, icon: '💾', title: 'Intel Extraction', desc: 'Hack 3 military terminals, defend against waves' },
                { id: 'vip_escort' as MissionType, icon: '🎖️', title: 'VIP Escort', desc: 'Guard the Diplomat through ambushes to extraction' },
              ].map(m => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, background: selectedMission === m.id ? 'rgba(0,135,81,0.2)' : 'rgba(255,255,255,0.03)', borderRadius: 10, border: selectedMission === m.id ? '2px solid #008751' : '1px solid rgba(255,255,255,0.1)', cursor: 'pointer' }} onClick={() => setSelectedMission(m.id)}>
                  <div style={{ fontSize: 32 }}>{m.icon}</div>
                  <div style={{ textAlign: 'left', flex: 1 }}>
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>{m.title}</div>
                    <div style={{ color: '#888', fontSize: 12 }}>{m.desc}</div>
                  </div>
                  <Icons.ChevronRight />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button style={buttonStyle(true)} onClick={() => startMission(selectedMode, selectedMission, selectedCamo, selectedWeapon)}>DEPLOY</button>
              <button style={buttonStyle()} onClick={() => handleMenuAction('back')}>BACK</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ─── MAIN MENU ─── */
  return (
    <div id="app" style={{ width: '100vw', height: '100vh', background: '#0b0f12', position: 'relative', overflow: 'hidden' }}>
      <div id="game-container" style={{ width: '100%', height: '100%' }} />

      {/* Top HUD bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 50, background: 'linear-gradient(180deg, rgba(0,0,0,0.7) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: '#008751', letterSpacing: 2 }}>NAIJA OPS</div>
          <div style={{ background: 'rgba(0,135,81,0.3)', padding: '4px 10px', borderRadius: 12, fontSize: 11, color: '#52b788' }}>
            {getRankTier(playerStats.xp)}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 14 }}>₦{playerStats.naira.toLocaleString()}</div>
          <div style={{ color: '#888', fontSize: 12 }}>XP: {playerStats.xp}</div>
        </div>
      </div>

      {/* Center menu overlay */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, pointerEvents: 'none' }}>
        <div style={{ textAlign: 'center', pointerEvents: 'auto' }}>
          <div style={{ fontSize: 56, fontWeight: 900, color: '#008751', letterSpacing: 6, textShadow: '0 0 40px rgba(0,135,81,0.5)', marginBottom: 4 }}>NAIJA OPS</div>
          <div style={{ fontSize: 14, color: '#52b788', letterSpacing: 8, marginBottom: 40 }}>TOURNAMENT EDITION</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <button style={{ ...buttonStyle(true), width: 260, padding: '16px', fontSize: 18 }} onClick={() => {
              if (selectedMode === 'daily') {
                startMission('daily', selectedMission, selectedCamo, selectedWeapon, true);
              } else {
                setSelectedMode('tournament');
                startMission('tournament', selectedMission, selectedCamo, selectedWeapon);
              }
            }}>
              <Icons.Play /> PLAY
            </button>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, width: 260 }}>
              <button style={buttonStyle()} onClick={() => { setSelectedMode('tournament'); startMission('tournament', selectedMission, selectedCamo, selectedWeapon); }}>
                <Icons.Trophy /> Tournament
              </button>
              <button style={buttonStyle()} onClick={() => { setSelectedMode('daily'); startMission('daily', selectedMission, selectedCamo, selectedWeapon, true); }}>
                <Icons.Zap /> Daily Challenge
              </button>
              <button style={buttonStyle()} onClick={() => setSelectedMode('mission')}>
                <Icons.Target /> Missions
              </button>
              <button style={buttonStyle()} onClick={() => { setSelectedMode('armory'); setShowArmory(true); }}>
                <Icons.Shield /> Armory
              </button>
              <button style={buttonStyle()} onClick={() => setShowLeaderboard(true)}>
                <Icons.Star /> Leaderboard
              </button>
              <button style={buttonStyle()} onClick={() => setShowTutorial(true)}>
                <Icons.Book /> Tutorial
              </button>
            </div>
          </div>

          <div style={{ marginTop: 32, color: '#555', fontSize: 11 }}>WASD Move • Mouse Aim • Click Fire • R Reload • G Grenade • ESC Pause</div>
        </div>
      </div>

      {/* Bottom status bar */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '12px 20px', display: 'flex', justifyContent: 'center', gap: 24, zIndex: 50, background: 'linear-gradient(0deg, rgba(0,0,0,0.7) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#888', fontSize: 12 }}>
          <Icons.Flag /> Wins: {playerStats.wins}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#888', fontSize: 12 }}>
          <Icons.Crosshair /> Best: {Object.values(playerStats.bestTimes).length > 0 ? Math.min(...Object.values(playerStats.bestTimes) as unknown as number[]) + 's' : '--'}
        </div>
      </div>
    </div>
  );
}

export default App;
