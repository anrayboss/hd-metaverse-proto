import { useEffect, useRef, useState } from 'react';
import {
  FixingState,
  getActivePlanetList,
  isAngleBody,
  PLANET_LABELS_ZH,
  PLANET_SYMBOLS,
  PlanetaryActivation,
  TERM_MAP,
} from '../engine/hdCalculator';
import { useChartsStore } from '../store/useChartsStore';
import { useViewStore } from '../store/useViewStore';
import { useStageStore } from '../store/useStageStore';
import { useDisplayDerived } from '../store/chartSelectors';
import { InfoModalRequest } from './InfoModal';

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
  const planetToggles = useViewStore((s) => s.planetToggles);
  const setShowChartDrawer = useViewStore((s) => s.setShowChartDrawer);

  const enterCorridorByGate = useStageStore((s) => s.enterCorridorByGate);

  const { derived } = useDisplayDerived();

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

          {/* 兩側星體閘門列表（點擊任一閘門直接進走廊；視角／星體／四箭頭切換已移至左上眼睛選單） */}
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
