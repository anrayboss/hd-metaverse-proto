import { useState } from 'react';
import {
  CENTERS,
  GATE_BY_NUMBER,
  MANDALA_GATES,
  QUADRANT_META,
  RING_RADII,
} from '../data/mandalaData';
import { CITY_OPTIONS, DEFAULT_CITY } from '../data/cities';
import { ENABLE_SUN_GUIDE, JourneyStage, useWorldStore } from '../store/useWorldStore';
import { useSceneConfigStore } from '../store/useSceneConfigStore';
import { getMandalaCenterZ } from '../world/WorldMapPreview3D';
import { bodyGraphPhysics, getCenterSpawnWorldPos } from '../world/bodyGraphPhysics';
import { avatarState } from '../world/avatarState';
import { ChartResultPanel } from './ChartResultPanel';
import { InfoModal, InfoModalRequest } from './InfoModal';

const ALL_STAGE_STEPS: Array<{ id: JourneyStage; label: string }> = [
  { id: 'intro', label: '鳥瞰入口' },
  { id: 'red-sun', label: '紅太陽卦象' },
  { id: 'corridor', label: '閘門走廊 (In)' },
  { id: 'bodygraph', label: '人體圖中庭' },
  { id: 'black-sun', label: '黑太陽走廊 (Out)' },
  { id: 'free-roam', label: '鳥瞰自由探索' },
];

const STAGE_STEPS = ENABLE_SUN_GUIDE
  ? ALL_STAGE_STEPS
  : ALL_STAGE_STEPS.filter((s) => s.id === 'intro' || s.id === 'free-roam');

const STATIONS_IN = [
  { r: RING_RADII.quadrant, label: '象限' },
  { r: RING_RADII.gateNumber, label: '數字' },
  { r: RING_RADII.centerBlock, label: '中心' },
  { r: RING_RADII.godhead, label: '神格' },
  { r: RING_RADII.zodiac, label: '星座' },
  { r: RING_RADII.trigram, label: '八卦' },
  { r: RING_RADII.codonToken, label: '密碼子環' },
  { r: RING_RADII.physiology, label: '生理對應' },
];

export function HudOverlay() {
  const displayMode = useWorldStore((s) => s.displayMode);
  const setDisplayMode = useWorldStore((s) => s.setDisplayMode);
  const stage = useWorldStore((s) => s.stage);
  const chart = useWorldStore((s) => s.chart);
  const isCalculatingChart = useWorldStore((s) => s.isCalculatingChart);
  const chartError = useWorldStore((s) => s.chartError);
  const chartRecords = useWorldStore((s) => s.chartRecords);
  const showChartDrawer = useWorldStore((s) => s.showChartDrawer);
  const selected = useWorldStore((s) => s.selected);
  const interiorSpace = useWorldStore((s) => s.interiorSpace);
  const showReceiptModal = useWorldStore((s) => s.showReceiptModal);
  const activeCorridorIndex = useWorldStore((s) => s.activeCorridorIndex);
  const corridorRadius = useWorldStore((s) => s.corridorRadius);
  const corridorDirection = useWorldStore((s) => s.corridorDirection);
  const setStage = useWorldStore((s) => s.setStage);
  const nextStage = useWorldStore((s) => s.nextStage);
  const prevStage = useWorldStore((s) => s.prevStage);
  const updateBirthData = useWorldStore((s) => s.updateBirthData);
  const generateFullChart = useWorldStore((s) => s.generateFullChart);
  const loadSavedRecord = useWorldStore((s) => s.loadSavedRecord);
  const setShowChartDrawer = useWorldStore((s) => s.setShowChartDrawer);
  const enterCorridorByGate = useWorldStore((s) => s.enterCorridorByGate);
  const enterCenterInterior = useWorldStore((s) => s.enterCenterInterior);
  const exitInteriorSpace = useWorldStore((s) => s.exitInteriorSpace);
  const switchAdjacentCorridor = useWorldStore((s) => s.switchAdjacentCorridor);
  const setCorridorRadius = useWorldStore((s) => s.setCorridorRadius);
  const toggleCorridorDirection = useWorldStore((s) => s.toggleCorridorDirection);
  const clearSelection = useWorldStore((s) => s.clearSelection);
  const setShowReceiptModal = useWorldStore((s) => s.setShowReceiptModal);

  const [personName, setPersonName] = useState(chart.name === '預設示例' ? '' : chart.name);
  const [birthDate, setBirthDate] = useState(chart.birthDate);
  const [birthTime, setBirthTime] = useState(chart.birthTime);
  const [cityId, setCityId] = useState(
    CITY_OPTIONS.find((c) => c.label === chart.locationLabel)?.id || DEFAULT_CITY.id
  );
  const [infoModal, setInfoModal] = useState<InfoModalRequest | null>(null);

  const selectedCity = CITY_OPTIONS.find((c) => c.id === cityId) || DEFAULT_CITY;

  const handleGenerateAndEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await generateFullChart(
      {
        name: personName.trim() || '無名',
        birthDate,
        birthTime,
        locationLabel: selectedCity.label,
        timezone: selectedCity.timezone,
        lat: selectedCity.lat,
        lng: selectedCity.lng,
      },
      true
    );
    if (res) {
      setStage(ENABLE_SUN_GUIDE ? 'red-sun' : 'free-roam');
    }
  };

  const handleJustCalculate = async () => {
    await generateFullChart(
      {
        name: personName.trim() || '無名',
        birthDate,
        birthTime,
        locationLabel: selectedCity.label,
        timezone: selectedCity.timezone,
        lat: selectedCity.lat,
        lng: selectedCity.lng,
      },
      true
    );
  };

  const selectedCenter =
    selected?.type === 'center' ? CENTERS.find((c) => c.id === selected.centerId) : null;
  const activeInteriorCenter =
    interiorSpace?.type === 'center'
      ? CENTERS.find((c) => c.id === interiorSpace.centerId) ?? null
      : null;

  const teleportToCenterRoom = (
    centerId: (typeof CENTERS)[number]['id'],
    fallbackWorldPos?: [number, number, number]
  ) => {
    const exactSpawn = getCenterSpawnWorldPos(centerId);
    if (exactSpawn) {
      enterCenterInterior(centerId, exactSpawn, true);
      return;
    }
    const info = CENTERS.find((c) => c.id === centerId);
    const cfg = useSceneConfigStore.getState().config;
    const mandalaCenterZ = getMandalaCenterZ(cfg.worldMapRadius);
    const pos: [number, number, number] =
      fallbackWorldPos ??
      (info
        ? [
            info.flatPos[0] * cfg.bodyGraphScale,
            cfg.bodyGraphFlatY + 0.55,
            info.flatPos[1] * cfg.bodyGraphScale + mandalaCenterZ,
          ]
        : [0, cfg.bodyGraphFlatY + 0.55, mandalaCenterZ]);
    enterCenterInterior(centerId, pos, true);
  };

  const handleExitMacroInterior = () => {
    const topY = Number.isFinite(bodyGraphPhysics.boundsMax.y)
      ? bodyGraphPhysics.boundsMax.y + 0.65
      : avatarState.position.y + 1.8;
    if (avatarState.position.y < topY) {
      avatarState.position.y = topY;
    }
    exitInteriorSpace();
  };
  const activeCorridorGate = MANDALA_GATES[activeCorridorIndex];
  const inCorridor = stage === 'corridor' || stage === 'black-sun';

  const orderedStations = corridorDirection === 'in' ? STATIONS_IN : [...STATIONS_IN].reverse();
  const closestStation = STATIONS_IN.reduce((best, cur) =>
    Math.abs(cur.r - corridorRadius) < Math.abs(best.r - corridorRadius) ? cur : best
  );

  const forwardSign = corridorDirection === 'in' ? -1 : 1;
  const leftStep: -1 | 1 = corridorDirection === 'in' ? -1 : 1;

  return (
    <div className="hud-root">
      <header className="hud-header hud-header--minimal">
        {/* 左上佔位（齒輪選單獨立固定於左上角） */}
        <div className="hud-header__spacer" />

        {displayMode === 'universe-3d' && (
          <nav className="stage-pills">
            {STAGE_STEPS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`stage-pill ${stage === s.id ? 'stage-pill--active' : ''}`}
                onClick={() => setStage(s.id)}
              >
                {s.label}
              </button>
            ))}
          </nav>
        )}

        <div className="header-actions">
          <button
            type="button"
            className={`btn-outline btn-icon-emoji ${showChartDrawer ? 'btn-outline--active' : ''}`}
            onClick={() => setShowChartDrawer(!showChartDrawer)}
            title={showChartDrawer ? '收合跑圖結果' : '展開跑圖結果'}
            aria-label="跑圖結果"
          >
            📊
          </button>
        </div>
      </header>

      {/* Stage 0：鳥瞰出生入口（僅在 3D 模式或點再跑一張切回 intro 時顯示） */}
      {displayMode === 'universe-3d' && stage === 'intro' && (
        <section className="intro-card" style={{ alignSelf: 'flex-start', margin: 'auto 0 0 0' }}>
          <h1>把自主權還給你</h1>
          <p className="intro-card__desc">
            輸入出生時間與地點，透過瑞士星曆表計算意識／無意識 30 筆星體閘門與爻線，並自動存入紀錄。
          </p>

          <form onSubmit={handleGenerateAndEnter} className="intro-form">
            <div className="form-row">
              <label>
                <span className="label-with-info">
                  稱呼
                  <button
                    type="button"
                    className="hd-info-btn"
                    onClick={() => setInfoModal({ mode: 'Label', category: 'name' })}
                  >
                    ℹ︎
                  </button>
                </span>
                <input
                  type="text"
                  placeholder="請輸入稱呼"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                />
              </label>

              <label>
                <span className="label-with-info">
                  出生城市／時區
                  <button
                    type="button"
                    className="hd-info-btn"
                    onClick={() => setInfoModal({ mode: 'Label', category: 'timezone' })}
                  >
                    ℹ︎
                  </button>
                </span>
                <select
                  className="hd-select"
                  value={cityId}
                  onChange={(e) => setCityId(e.target.value)}
                >
                  {CITY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}（{c.timezone}）
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-row">
              <label>
                <span className="label-with-info">
                  出生日期
                  <button
                    type="button"
                    className="hd-info-btn"
                    onClick={() => setInfoModal({ mode: 'Label', category: 'birthdate' })}
                  >
                    ℹ︎
                  </button>
                </span>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    updateBirthData(e.target.value, birthTime);
                  }}
                  required
                />
              </label>
              <label>
                <span className="label-with-info">
                  出生時間
                  <button
                    type="button"
                    className="hd-info-btn"
                    onClick={() => setInfoModal({ mode: 'Label', category: 'birthtime' })}
                  >
                    ℹ︎
                  </button>
                </span>
                <input
                  type="time"
                  value={birthTime}
                  onChange={(e) => {
                    setBirthTime(e.target.value);
                    updateBirthData(birthDate, e.target.value);
                  }}
                  required
                />
              </label>
            </div>

            {chartRecords.length > 0 && (
              <div className="intro-history-row">
                <select
                  className="hd-select"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) loadSavedRecord(e.target.value);
                  }}
                >
                  <option value="">📂 快速載入歷史紀錄（{chartRecords.length} 筆）</option>
                  {chartRecords.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.name} · {rec.birthDate} {rec.birthTime} ({rec.locationLabel})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="live-preview">
              <div className="preview-item preview-item--red">
                <span className="preview-label">紅太陽入口（-88°）</span>
                <strong>
                  Gate {chart.redSun.gate}.{chart.redSun.line} · {chart.redSun.gateInfo.ichingName}
                </strong>
              </div>
              <div className="preview-item preview-item--black">
                <span className="preview-label">黑太陽出口</span>
                <strong>
                  Gate {chart.blackSun.gate}.{chart.blackSun.line} ·{' '}
                  {chart.blackSun.gateInfo.ichingName}
                </strong>
              </div>
            </div>

            {chartError && <div className="hd-error-msg">計算失敗：{chartError}</div>}

            <div className="guide-actions">
              <button
                type="submit"
                className="btn-primary"
                style={{ flex: 1 }}
                disabled={isCalculatingChart}
              >
                {isCalculatingChart ? '星曆計算中…' : '繪製人類圖並進入 →'}
              </button>
              <button
                type="button"
                className="btn-outline"
                disabled={isCalculatingChart}
                onClick={handleJustCalculate}
              >
                僅跑圖檢視
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Stages 1 & 3 */}
      {displayMode === 'universe-3d' && !interiorSpace && (stage === 'red-sun' || stage === 'bodygraph') && (
        <section className="guide-panel">
          {stage === 'red-sun' && (
            <>
              <span className="guide-badge guide-badge--red">STEP 1 · 紅太陽卦象</span>
              <h2>
                Gate {chart.redSun.gate}.{chart.redSun.line}（{chart.redSun.gateInfo.ichingName}）
              </h2>
              <p>點擊卦象或按下一步，沿 1/64 走廊由外向內穿越 8 層立體物件進入人體圖。</p>
            </>
          )}

          {stage === 'bodygraph' && (
            <>
              <span className="guide-badge guide-badge--cyan">STEP 3 · 人體圖中庭</span>
              <h2>中央九大中心與磁單極</h2>
              <p>
                下一步將轉向你的黑太陽閘門（Gate {chart.blackSun.gate}），由內向外走完反向順序走出曼陀羅。
              </p>
            </>
          )}

          <div className="guide-actions">
            <button type="button" className="btn-ghost" onClick={prevStage}>
              ← 上一步
            </button>
            <button type="button" className="btn-primary" onClick={nextStage}>
              {stage === 'red-sun' ? '進入紅太陽走廊 (In) →' : '從黑太陽走廊走出 (Out) →'}
            </button>
          </div>
        </section>
      )}

      {/* Stages 2 & 4：完整 1/64 閘門走廊（In / Out 雙向） */}
      {displayMode === 'universe-3d' && inCorridor && (
        <section className="guide-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="guide-badge guide-badge--cyan">
              Gate {activeCorridorGate.gate} 走廊｜
              {corridorDirection === 'in' ? 'IN（外 → 人體圖）' : 'OUT（人體圖 → 外）'}
            </span>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={toggleCorridorDirection}
            >
              🔄 切換 {corridorDirection === 'in' ? 'Out 反向' : 'In 進人體'} (R)
            </button>
          </div>

          <h2>
            Gate {activeCorridorGate.gate} · {activeCorridorGate.ichingName}
          </h2>

          {/* 8 站進度條（In 正序 / Out 逆序） */}
          <div className="station-strip">
            {orderedStations.map((st) => (
              <button
                key={st.label}
                type="button"
                className={`station-chip ${closestStation.label === st.label ? 'station-chip--active' : ''}`}
                onClick={() => setCorridorRadius(st.r + (corridorDirection === 'in' ? 4.5 : -4.5))}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="corridor-pad" style={{ marginTop: 10 }}>
            <button type="button" className="btn-ghost" onClick={() => switchAdjacentCorridor(leftStep)}>
              ← 左鄰閘門
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCorridorRadius(corridorRadius + forwardSign * 6)}
            >
              ↑ 前進 (W)
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCorridorRadius(corridorRadius - forwardSign * 6)}
            >
              ↓ 後退 (S)
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => switchAdjacentCorridor((leftStep * -1) as -1 | 1)}
            >
              右鄰閘門 →
            </button>
          </div>

          <div className="guide-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn-ghost" onClick={() => setStage('free-roam')}>
              回鳥瞰視角
            </button>
            <button type="button" className="btn-primary" onClick={nextStage}>
              {stage === 'corridor' ? '進入中央人體圖 →' : '完成並切回鳥瞰探索 →'}
            </button>
          </div>
        </section>
      )}

      {/* 右側完整跑圖結果面板（Zen HD + Ra 標籤包預設折疊 + 視角/行星切換 + 30 星體列表） */}
      {showChartDrawer && (
        <ChartResultPanel
          onOpenInfo={(req) => setInfoModal(req)}
          onNewChart={() => {
            setShowChartDrawer(false);
            setDisplayMode('universe-3d');
            setStage('intro');
          }}
        />
      )}

      {/* 巨觀人體圖物理空間內狀態列（顯示目前所在中心／通道與快速退出捷徑） */}
      {displayMode === 'universe-3d' && interiorSpace && (
        <div className="macro-interior-bar">
          <div className="macro-interior-bar__info">
            <span className="guide-badge guide-badge--cyan">
              {interiorSpace.type === 'center' ? '中心房間內' : '通道管線內'}
            </span>
            <strong>
              {activeInteriorCenter
                ? `${activeInteriorCenter.name} (${activeInteriorCenter.enName})`
                : interiorSpace.type === 'channel'
                  ? `通道 ${interiorSpace.channelId} · ${interiorSpace.name}`
                  : '人體圖內部空間'}
            </strong>
            <span className="macro-interior-bar__hint">
              {interiorSpace.type === 'center'
                ? 'WASD 移動進通道・E 向上飛出房間・ESC 退出'
                : 'WASD 沿通道穿梭至相連中心・通道壁不可直接進出外部'}
            </span>
          </div>
          <button
            type="button"
            className="btn-outline"
            style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
            onClick={handleExitMacroInterior}
          >
            ↑ 飛出至外部 (ESC)
          </button>
        </div>
      )}

      {/* 閘門／中心／通道檢視卡（支援滑鼠／觸控點擊跳出 UI 傳送按鈕；跑圖面板開啟時自動靠左避免遮擋） */}
      {displayMode === 'universe-3d' && selected && !interiorSpace && (
        selected.type === 'channel' && selected.cards && selected.cards.length > 0 ? (
          <div className={`inspector-card-stack ${showChartDrawer ? 'inspector-card-stack--left' : ''}`}>
            <div className="inspector-card-stack__head">
              <span>Gate {selected.sourceGate} 整合通道（共 {selected.cards.length} 條）</span>
              <button type="button" className="inspector-close-inline" onClick={clearSelection}>
                ✕
              </button>
            </div>
            {selected.cards.map((card) => {
              const cAId = GATE_BY_NUMBER[card.gates[0]]?.centerId;
              const cBId = GATE_BY_NUMBER[card.gates[1]]?.centerId;
              const cA = cAId ? CENTERS.find((c) => c.id === cAId) : null;
              const cB = cBId ? CENTERS.find((c) => c.id === cBId) : null;
              return (
                <aside key={card.channelId} className="inspector-card inspector-card--stacked">
                  <span className="guide-badge guide-badge--gold">
                    通道 · {card.channelId}
                  </span>
                  <h3>{card.name}</h3>
                  {card.description && (
                    <p className="inspector-lead">{card.description}</p>
                  )}
                  <div className="inspector-meta" style={{ marginBottom: 8 }}>
                    連接閘門：Gate {card.gates[0]} ↔ Gate {card.gates[1]}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {cA && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ flex: 1, minWidth: 110, padding: '6px 10px', fontSize: 12 }}
                        onClick={() => teleportToCenterRoom(cA.id)}
                      >
                        🚪 傳送進 {cA.name}
                      </button>
                    )}
                    {cB && cB.id !== cA?.id && (
                      <button
                        type="button"
                        className="btn-outline"
                        style={{ flex: 1, minWidth: 110, padding: '6px 10px', fontSize: 12 }}
                        onClick={() => teleportToCenterRoom(cB.id)}
                      >
                        🚪 傳送進 {cB.name}
                      </button>
                    )}
                  </div>
                </aside>
              );
            })}
          </div>
        ) : (
        <aside className={`inspector-card ${showChartDrawer ? 'inspector-card--left' : ''}`}>
          <button type="button" className="inspector-close" onClick={clearSelection}>
            ✕
          </button>

          {selected.type === 'gate' && (
            <>
              <span
                className="guide-badge"
                style={{
                  borderColor: QUADRANT_META[selected.gate.quadrant].color,
                  color: QUADRANT_META[selected.gate.quadrant].color,
                }}
              >
                {QUADRANT_META[selected.gate.quadrant].name}
              </span>
              <h3>
                Gate {selected.gate.gate} · {selected.gate.ichingName}
              </h3>

              <div className="layers-grid">
                <div><span>1. 象限</span><strong>{QUADRANT_META[selected.gate.quadrant].shortName}</strong></div>
                <div><span>2. 數字</span><strong>{selected.gate.gate}</strong></div>
                <div><span>3. 中心</span><strong>{CENTERS.find((c) => c.id === selected.gate.centerId)?.name}</strong></div>
                <div><span>4. 神格</span><strong>{selected.gate.godhead}</strong></div>
                <div><span>5. 星座</span><strong>{selected.gate.zodiac}</strong></div>
                <div><span>6. 八卦</span><strong>{selected.gate.trigram}</strong></div>
                <div><span>7. 密碼子環</span><strong>{selected.gate.codonRing}</strong></div>
                <div><span>8. 生理對應</span><strong>{selected.gate.physiology}</strong></div>
              </div>

              {!inCorridor && (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => enterCorridorByGate(selected.gate.gate, 'in', 85)}
                >
                  進入 Gate {selected.gate.gate} 走廊 (In) →
                </button>
              )}
            </>
          )}

          {selectedCenter && selected.type === 'center' && (
            <>
              <span className="guide-badge guide-badge--cyan">
                {chart.definedCenters.includes(selectedCenter.id) ? '已定義中心' : '空白中心'}
              </span>
              <h3>
                {selectedCenter.name} ({selectedCenter.enName})
              </h3>
              <p className="inspector-lead">{selectedCenter.theme}</p>
              <div className="inspector-meta">
                包含閘門：{selectedCenter.gates.map((g) => `#${g}`).join(' ')}
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', marginTop: 10 }}
                onClick={() => teleportToCenterRoom(selectedCenter.id, selected.worldPos)}
              >
                🚪 直接傳送進入 {selectedCenter.name} →
              </button>
            </>
          )}

          {selected.type === 'channel' && (() => {
            const cAId = GATE_BY_NUMBER[selected.gates[0]]?.centerId;
            const cBId = GATE_BY_NUMBER[selected.gates[1]]?.centerId;
            const cA = cAId ? CENTERS.find((c) => c.id === cAId) : null;
            const cB = cBId ? CENTERS.find((c) => c.id === cBId) : null;
            return (
              <>
                <span className="guide-badge guide-badge--gold">
                  通道 · {selected.channelId}
                </span>
                <h3>{selected.name}</h3>
                {selected.description && (
                  <p className="inspector-lead">{selected.description}</p>
                )}
                <div className="inspector-meta" style={{ marginBottom: 10 }}>
                  連接閘門：Gate {selected.gates[0]} ↔ Gate {selected.gates[1]}（通道僅連通兩端中心，請由相連中心進入）
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {cA && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ flex: 1, minWidth: 120 }}
                      onClick={() => teleportToCenterRoom(cA.id)}
                    >
                      🚪 傳送進 {cA.name}
                    </button>
                  )}
                  {cB && cB.id !== cA?.id && (
                    <button
                      type="button"
                      className="btn-outline"
                      style={{ flex: 1, minWidth: 120 }}
                      onClick={() => teleportToCenterRoom(cB.id)}
                    >
                      🚪 傳送進 {cB.name}
                    </button>
                  )}
                </div>
              </>
            );
          })()}
        </aside>
        )
      )}

      {showReceiptModal && (
        <div className="modal-backdrop" onClick={() => setShowReceiptModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="inspector-close" onClick={() => setShowReceiptModal(false)}>
              ✕
            </button>
            <span className="guide-badge guide-badge--gold">本命能量座標卡</span>
            <h2>
              {chart.name} · {chart.birthDate} {chart.birthTime}
            </h2>
            <div className="receipt-grid">
              <div className="receipt-box receipt-box--red">
                <div className="receipt-label">紅太陽入口</div>
                <div className="receipt-val">
                  Gate {chart.redSun.gate}.{chart.redSun.line} · {chart.redSun.gateInfo.ichingName}
                </div>
                <div className="receipt-sub">生理：{chart.redSun.gateInfo.physiology}</div>
              </div>
              <div className="receipt-box receipt-box--black">
                <div className="receipt-label">黑太陽出口</div>
                <div className="receipt-val">
                  Gate {chart.blackSun.gate}.{chart.blackSun.line} · {chart.blackSun.gateInfo.ichingName}
                </div>
                <div className="receipt-sub">生理：{chart.blackSun.gateInfo.physiology}</div>
              </div>
            </div>
            <p className="receipt-note">{chart.ephemerisNote}</p>
            <div className="cta-group">
              <a className="btn-primary" href="https://hdlifestyle.online/self-study-manual/" target="_blank" rel="noreferrer">
                人類設計自學手冊 →
              </a>
              <a className="btn-outline" href="https://human-design-alive.onrender.com/" target="_blank" rel="noreferrer">
                Human Design Alive
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 過往 2D 跑圖完整字典說明 Modal */}
      <InfoModal request={infoModal} onClose={() => setInfoModal(null)} />
    </div>
  );
}
