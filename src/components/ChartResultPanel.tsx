import { useEffect, useRef, useState } from 'react';
import {
  FixingState,
  getActivePlanetList,
  isAngleBody,
  PLANET_LABELS_ZH,
  PLANET_SYMBOLS,
  PlanetaryActivation,
  TERM_MAP,
  ViewMode,
} from '../engine/hdCalculator';
import { useChartsStore } from '../store/useChartsStore';
import { useViewStore, VariableDetailLevel } from '../store/useViewStore';
import { useStageStore } from '../store/useStageStore';
import { useDisplayDerived } from '../store/chartSelectors';
import { InfoModalRequest } from './InfoModal';

const VARIABLE_LEVEL_LABELS: Array<{ level: VariableDetailLevel; label: string }> = [
  { level: 0, label: '隱藏' },
  { level: 1, label: '純箭頭' },
  { level: 2, label: 'CT' },
  { level: 3, label: 'CTB' },
];

function getFixingSymbol(state: FixingState): string {
  if (state === 'Exalted') return '▲';
  if (state === 'Detriment') return '▼';
  if (state === 'Both') return '▲▼';
  return '';
}

function InfoBtn({
  onClick,
}: {
  onClick: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      className="hd-info-btn"
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      title="查看說明"
    >
      ℹ︎
    </button>
  );
}

const AVATAR_STORAGE_KEY = 'hd_player_avatars_v1';

function loadPlayerAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function savePlayerAvatar(recordKey: string, dataUrl: string): void {
  if (typeof window === 'undefined') return;
  try {
    const map = loadPlayerAvatars();
    map[recordKey] = dataUrl;
    window.localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function ChartResultPanel({
  onOpenInfo,
  onNewChart,
}: {
  onOpenInfo: (req: InfoModalRequest) => void;
  onNewChart: () => void;
}) {
  const chart = useChartsStore((s) => s.chart);
  const chartRecords = useChartsStore((s) => s.chartRecords);
  const loadSavedRecord = useChartsStore((s) => s.loadSavedRecord);

  const viewMode = useViewStore((s) => s.viewMode);
  const variableDetailLevel = useViewStore((s) => s.variableDetailLevel);
  const planetToggles = useViewStore((s) => s.planetToggles);
  const setViewMode = useViewStore((s) => s.setViewMode);
  const setVariableDetailLevel = useViewStore((s) => s.setVariableDetailLevel);
  const stepVariableDetailLevel = useViewStore((s) => s.stepVariableDetailLevel);
  const togglePlanet = useViewStore((s) => s.togglePlanet);
  const setShowChartDrawer = useViewStore((s) => s.setShowChartDrawer);

  const enterCorridorByGate = useStageStore((s) => s.enterCorridorByGate);

  const { derived } = useDisplayDerived();

  const varSectionRef = useRef<HTMLDivElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const recordKey = `${chart.name}|${chart.birthDate}|${chart.birthTime}|${chart.timezone}`;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => loadPlayerAvatars()[recordKey] ?? null);

  useEffect(() => {
    setAvatarUrl(loadPlayerAvatars()[recordKey] ?? null);
  }, [recordKey]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        savePlayerAvatar(recordKey, reader.result);
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const el = varSectionRef.current;
    if (!el) return;
    let lastWheelAt = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheelAt < 140) return;
      lastWheelAt = now;
      // 向上滾增加數值顯示、向下滾減少
      stepVariableDetailLevel(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [stepVariableDetailLevel]);

  const activePlanets = getActivePlanetList(planetToggles);

  const renderPlanetColumn = (
    title: string,
    sideClass: string,
    sideData: Record<string, PlanetaryActivation> | null,
    visible: boolean
  ) => (
    <div className={`hd-planet-col ${sideClass} ${visible ? '' : 'hd-planet-col--hidden'}`}>
      <div className="hd-planet-col__head">{title}</div>
      {sideData &&
        activePlanets.map((body) => {
          const item = sideData[body];
          if (!item) return null;
          const fixSym = getFixingSymbol(item.fixingState);
          const isDesignAngle = sideClass.includes('design') && isAngleBody(body);
          const isOverlayOnly =
            body === 'Lilith' ||
            isAngleBody(body) ||
            (!planetToggles.nodes && (body === 'North Node' || body === 'South Node'));
          return (
            <button
              key={`${sideClass}-${body}`}
              type="button"
              className="hd-planet-row"
              style={isOverlayOnly ? { opacity: isDesignAngle ? 0.58 : 0.72 } : undefined}
              title={`${PLANET_LABELS_ZH[body]}｜Gate ${item.gate}.${item.line}（C${item.color} T${item.tone} B${item.base}）${isDesignAngle ? '｜占星盤不使用出生前 88°，無意識側僅供參考（曼陀羅僅顯示意識側）' : isOverlayOnly ? '｜僅標示星體環與爻線，不參與人體圖' : ''}｜點擊進入走廊`}
              onClick={() => enterCorridorByGate(item.gate, sideClass.includes('design') ? 'in' : 'out')}
            >
              <span
                className="hd-planet-sym"
                style={isAngleBody(body) ? { fontSize: '0.68em', letterSpacing: '-0.03em' } : undefined}
              >
                {PLANET_SYMBOLS[body]}
              </span>
              <span className="hd-planet-val">
                {item.gate}
                <span className="hd-planet-line">.{item.line}</span>
                {isDesignAngle && (
                  <span
                    style={{
                      marginLeft: 4,
                      fontSize: '0.62em',
                      opacity: 0.85,
                      fontWeight: 500,
                      letterSpacing: 0,
                    }}
                  >
                    僅供參考
                  </span>
                )}
              </span>
              <span className="hd-planet-fix">{fixSym}</span>
            </button>
          );
        })}
    </div>
  );

  const viewModes: Array<{ mode: ViewMode; label: string }> = [
    { mode: 0, label: '無意識' },
    { mode: 1, label: '本命圖' },
    { mode: 2, label: '意識' },
  ];

  const showDesignSide = viewMode === 0 || viewMode === 1;
  const showPersonalitySide = viewMode === 1 || viewMode === 2;

  return (
    <aside className="chart-drawer" aria-label="玩家 RPG 數值面板">
      <div className="chart-drawer__top">
        <div className="rpg-profile-bar">
          <button
            type="button"
            className="rpg-avatar-btn"
            onClick={() => avatarInputRef.current?.click()}
            title="點擊設定此檔案代表相片（本機記憶）"
            aria-label="設定玩家代表相片"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt={chart.name} className="rpg-avatar-img" />
            ) : (
              <span>👤</span>
            )}
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleAvatarUpload}
          />
          <div className="rpg-profile-info">
            <div className="rpg-profile-name-row">
              <span className="chart-drawer__name">
                {chart.name === '當下流日' ? '當下流日' : chart.name}
              </span>
              <button
                type="button"
                className="rpg-switch-btn"
                onClick={onNewChart}
                title="回到出生資料輸入與命例搜尋頁"
              >
                切換玩家
              </button>
            </div>
            <div className="chart-drawer__meta">
              {chart.birthDate} {chart.birthTime} · {chart.locationLabel}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="inspector-close"
          style={{ position: 'static' }}
          onClick={() => setShowChartDrawer(false)}
          title="收合玩家面板"
        >
          ✕
        </button>
      </div>

      {/* 歷史紀錄切換列 */}
      {chartRecords.length > 0 && (
        <div className="chart-drawer__history">
          <select
            className="hd-select"
            value={`${chart.name}|${chart.birthDate}|${chart.birthTime}|${chart.timezone}`}
            onChange={(e) => loadSavedRecord(e.target.value)}
            aria-label="切換已存檔紀錄"
          >
            {chartRecords.map((rec) => (
              <option key={rec.id} value={rec.id}>
                📁 {rec.name}（{rec.birthDate} {rec.birthTime}）
              </option>
            ))}
          </select>
          <span className="hd-saved-pill" title="已存於瀏覽器 localStorage">
            {`🗂 ${chartRecords.length} 筆`}
          </span>
        </div>
      )}

      {!derived ? (
        <div className="chart-drawer__loading">正在透過瑞士星曆表計算 30 筆星體資料…</div>
      ) : (
        <div className="chart-drawer__scroll">
          {/* Zen Human Design（主力區塊） */}
          <div className="hd-panel-group">
            <div className="hd-group-title">
              <span>Zen Human Design</span>
              <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'ZenHD' })} />
            </div>

            <div className="hd-info-item">
              <span className="hd-info-label">
                能量區塊
                <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Definition' })} />
              </span>
              <div className="hd-value-wrap">
                <span className="hd-info-val">{TERM_MAP[derived.Definition] || derived.Definition}</span>
                <InfoBtn
                  onClick={() =>
                    onOpenInfo({ mode: 'Value', category: 'Definition', rawValue: derived.Definition })
                  }
                />
              </div>
            </div>

            <div className="hd-info-item">
              <span className="hd-info-label">
                模式
                <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Mode' })} />
              </span>
              <div className="hd-value-wrap">
                <span className="hd-info-val">{TERM_MAP[derived.Mode] || derived.Mode}</span>
                <InfoBtn
                  onClick={() => onOpenInfo({ mode: 'Value', category: 'Mode', rawValue: derived.Mode })}
                />
              </div>
            </div>
          </div>

          {/* Ra 標籤包（維持預設折疊） */}
          <details className="hd-panel-group hd-details">
            <summary className="hd-details__summary">
              <span>Ra 標籤包</span>
              <InfoBtn
                onClick={(e) => {
                  e.preventDefault();
                  onOpenInfo({ mode: 'Label', category: 'RaTags' });
                }}
              />
            </summary>

            <div className="hd-details__body">
              <div className="hd-info-item">
                <span className="hd-info-label">
                  形象
                  <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Profile' })} />
                </span>
                <div className="hd-value-wrap">
                  <span className="hd-info-val">{derived.Profile}</span>
                  <InfoBtn
                    onClick={() =>
                      onOpenInfo({ mode: 'Value', category: 'Profile', rawValue: derived.Profile })
                    }
                  />
                </div>
              </div>

              <div className="hd-info-item">
                <span className="hd-info-label">
                  角色定位
                  <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Type' })} />
                </span>
                <div className="hd-value-wrap">
                  <span className="hd-info-val">{TERM_MAP[derived.Type] || derived.Type}</span>
                  <InfoBtn
                    onClick={() => onOpenInfo({ mode: 'Value', category: 'Type', rawValue: derived.Type })}
                  />
                </div>
              </div>

              <div className="hd-info-item">
                <span className="hd-info-label">
                  內在智慧
                  <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Authority' })} />
                </span>
                <div className="hd-value-wrap">
                  <span className="hd-info-val">{TERM_MAP[derived.Authority] || derived.Authority}</span>
                  <InfoBtn
                    onClick={() =>
                      onOpenInfo({ mode: 'Value', category: 'Authority', rawValue: derived.Authority })
                    }
                  />
                </div>
              </div>

              <div className="hd-info-item">
                <span className="hd-info-label">
                  策略
                  <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Strategy' })} />
                </span>
                <div className="hd-value-wrap">
                  <span className="hd-info-val">{TERM_MAP[derived.Strategy] || derived.Strategy}</span>
                  <InfoBtn
                    onClick={() =>
                      onOpenInfo({ mode: 'Value', category: 'Strategy', rawValue: derived.Strategy })
                    }
                  />
                </div>
              </div>

              <div className="hd-info-item hd-info-item--stack">
                <span className="hd-info-label">
                  人生主題
                  <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'Cross' })} />
                </span>
                <div className="hd-value-wrap">
                  <span className="hd-info-val">
                    {derived.CrossChinese}
                    {derived.CrossMatched !== 'exact' && (
                      <span
                        title={
                          derived.CrossMatched === 'fuzzy'
                            ? '輪迴交叉採模糊比對（字典括號與四閘門未完全一致）'
                            : '輪迴交叉查無字典項目'
                        }
                        style={{
                          marginLeft: 6,
                          color: '#f59e0b',
                          fontSize: '0.82em',
                          fontWeight: 600,
                        }}
                      >
                        ⚠️
                      </span>
                    )}
                  </span>
                  <InfoBtn
                    onClick={() =>
                      onOpenInfo({ mode: 'Value', category: 'Cross', rawValue: derived.CrossChinese })
                    }
                  />
                </div>
              </div>
            </div>
          </details>

          {/* 視角切換 */}
          <div className="hd-control-block">
            <div className="hd-control-title">
              <span>視角切換</span>
              <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'cons_uncons' })} />
            </div>
            <div className="hd-btn-row">
              {viewModes.map((vm) => (
                <button
                  key={vm.mode}
                  type="button"
                  className={`hd-seg-btn ${viewMode === vm.mode ? 'hd-seg-btn--active' : ''}`}
                  onClick={() => setViewMode(vm.mode)}
                >
                  {vm.label}
                </button>
              ))}
            </div>
          </div>

          {/* 行星切換 */}
          <div className="hd-control-block">
            <div className="hd-control-title">
              <span>行星切換</span>
              <InfoBtn onClick={() => onOpenInfo({ mode: 'Label', category: 'asteroid' })} />
            </div>
            <div className="hd-btn-row">
              <button
                type="button"
                className={`hd-seg-btn ${planetToggles.nodes ? 'hd-seg-btn--active' : ''}`}
                onClick={() => togglePlanet('nodes')}
              >
                南北交
              </button>
              <button
                type="button"
                className={`hd-seg-btn ${planetToggles.chiron ? 'hd-seg-btn--active' : ''}`}
                onClick={() => togglePlanet('chiron')}
              >
                凱龍星
              </button>
              <button
                type="button"
                className={`hd-seg-btn ${planetToggles.lilith ? 'hd-seg-btn--active' : ''}`}
                onClick={() => togglePlanet('lilith')}
              >
                莉莉絲
              </button>
              <button
                type="button"
                className={`hd-seg-btn ${planetToggles.angles ? 'hd-seg-btn--active' : ''}`}
                onClick={() => togglePlanet('angles')}
              >
                四大尖軸
              </button>
            </div>
          </div>

          {/* 四箭頭 Variables（左上=吸收、右上=動機、左下=環境、右下=視角；支援滾輪與控制 bar 切換 隱藏 / 純箭頭 / CT / CTB） */}
          <div
            ref={varSectionRef}
            className="hd-control-block hd-variables-section"
            title="滑鼠滾輪或拖曳控制條切換：隱藏 ↔ 純箭頭 ↔ CT ↔ CTB"
          >
            <div className="hd-control-title hd-var-header">
              <span>四箭頭數值</span>
              <span className="hd-var-hint">滾輪 / 拖曳</span>
            </div>

            <div className="hd-var-bar">
              <input
                type="range"
                className="hd-var-slider"
                min={0}
                max={3}
                step={1}
                value={variableDetailLevel}
                onChange={(e) => setVariableDetailLevel(Number(e.target.value) as VariableDetailLevel)}
                aria-label="四箭頭數值顯示層級"
              />
              <div className="hd-var-ticks hd-var-ticks--4">
                {VARIABLE_LEVEL_LABELS.map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    className={`hd-var-tick ${variableDetailLevel === item.level ? 'hd-var-tick--active' : ''}`}
                    onClick={() => setVariableDetailLevel(item.level)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="hd-variables-grid">
              {derived.variables.map((v) => {
                const isNodeArrow = v.position === 'bl' || v.position === 'br';
                const sideVisible =
                  (v.side === 'design' && showDesignSide) ||
                  (v.side === 'personality' && showPersonalitySide);
                const visible =
                  sideVisible && (!isNodeArrow || planetToggles.nodes) && variableDetailLevel >= 1;
                return (
                  <div
                    key={v.position}
                    className={`hd-var-chip hd-var-chip--${v.side} ${visible ? '' : 'hd-var-chip--hidden'}`}
                    title={`${v.label}｜C${v.color} T${v.tone} B${v.base}`}
                  >
                    <div className="hd-var-top">
                      <span className="hd-var-arrow">{v.isLeft ? '◀' : '▶'}</span>
                      <span className="hd-var-label">{v.label}</span>
                    </div>
                    {variableDetailLevel >= 2 && (
                      <div className="hd-var-ctb">
                        {variableDetailLevel >= 3
                          ? `C${v.color} T${v.tone} B${v.base}`
                          : `C${v.color} T${v.tone}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 兩側星體列表（點擊任一閘門直接進走廊） */}
          <div className="hd-planets-split">
            {renderPlanetColumn('無意識 Design', 'hd-planet-col--design', chart.design, showDesignSide)}
            {renderPlanetColumn(
              '意識 Personality',
              'hd-planet-col--personality',
              chart.personality,
              showPersonalitySide
            )}
          </div>

          <div className="hd-drawer-footer">
            <button type="button" className="btn-outline" style={{ width: '100%' }} onClick={onNewChart}>
              再跑一張
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
