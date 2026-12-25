/**
 * 左上角元宇宙玩家「眼睛 👁️ icon」互斥選單
 *
 * - 點擊左上眼睛按鈕展開／收合，內含兩個互斥展開資料夾（開一個自動關另一個）：
 *   1. 📁 檢視與分層：視角切換、行星切換、四箭頭切換、立體中心環切換(checkbox)、人類設計冰山層級
 *   2. 📁 前端調色盤：核心色彩即時調整（自動寫入 localStorage）＋ 一鍵重設
 */
import { useState } from 'react';
import {
  ICEBERG_LEVELS,
  IcebergLevel,
  useViewStore,
  VariableDetailLevel,
} from '../store/useViewStore';
import { SceneConfig, useSceneConfigStore } from '../store/useSceneConfigStore';
import { PlanetToggles, ViewMode } from '../engine/hdCalculator';

type EyeFolder = 'view' | 'palette' | null;

const VIEW_MODES: Array<{ mode: ViewMode; label: string }> = [
  { mode: 0, label: '無意識' },
  { mode: 1, label: '本命圖' },
  { mode: 2, label: '意識' },
];

const PLANET_TOGGLE_ITEMS: Array<{ key: keyof PlanetToggles; label: string }> = [
  { key: 'nodes', label: '南北交' },
  { key: 'chiron', label: '凱龍' },
  { key: 'lilith', label: '莉莉絲' },
  { key: 'angles', label: '四大尖軸' },
];

const VARIABLE_LEVELS: Array<{ level: VariableDetailLevel; label: string }> = [
  { level: 0, label: '隱藏' },
  { level: 1, label: '純箭頭' },
  { level: 2, label: 'CT' },
  { level: 3, label: 'CTB' },
];

const QUICK_PALETTE_ITEMS: Array<{ key: keyof SceneConfig; label: string }> = [
  { key: 'colorDesign', label: '無意識紅' },
  { key: 'colorPersonality', label: '意識黑' },
  { key: 'colorBoth', label: '雙定義色' },
  { key: 'colorActiveGateBg', label: '定義閘門底' },
  { key: 'colorFloorLight', label: '淺色底盤' },
  { key: 'colorChannelActive', label: '定義通道' },
  { key: 'colorChannelInactive', label: '未定義通道' },
  { key: 'colorCenterHead', label: '頂輪' },
  { key: 'colorCenterAjna', label: '邏輯' },
  { key: 'colorCenterThroat', label: '喉嚨' },
  { key: 'colorCenterG', label: 'G 中心' },
  { key: 'colorCenterEgo', label: '意志力' },
  { key: 'colorCenterSolar', label: '情緒' },
  { key: 'colorCenterSpleen', label: '直覺' },
  { key: 'colorCenterSacral', label: '薦骨' },
  { key: 'colorCenterRoot', label: '根部' },
];

export function PlayerEyeMenu() {
  const [open, setOpen] = useState(false);
  const [activeFolder, setActiveFolder] = useState<EyeFolder>('view');

  const viewMode = useViewStore((s) => s.viewMode);
  const setViewMode = useViewStore((s) => s.setViewMode);
  const planetToggles = useViewStore((s) => s.planetToggles);
  const togglePlanet = useViewStore((s) => s.togglePlanet);
  const variableDetailLevel = useViewStore((s) => s.variableDetailLevel);
  const setVariableDetailLevel = useViewStore((s) => s.setVariableDetailLevel);
  const showCenterMarkerRing = useViewStore((s) => s.showCenterMarkerRing);
  const toggleCenterMarkerRing = useViewStore((s) => s.toggleCenterMarkerRing);
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const setIcebergLevel = useViewStore((s) => s.setIcebergLevel);

  const config = useSceneConfigStore((s) => s.config);
  const setConfig = useSceneConfigStore((s) => s.setConfig);
  const resetPalette = useSceneConfigStore((s) => s.resetPalette);

  const toggleFolder = (folder: 'view' | 'palette') => {
    setActiveFolder((prev) => (prev === folder ? null : folder));
  };

  return (
    <div className="player-eye-menu">
      <button
        type="button"
        className={`player-icon-btn ${open ? 'player-icon-btn--active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="檢視與視覺控制（視角／行星／四箭頭／立體中心環／冰山分層／調色盤）"
        aria-label="檢視與視覺控制"
        aria-expanded={open}
      >
        👁️
      </button>

      {open && (
        <div className="player-eye-panel" onClick={(e) => e.stopPropagation()}>
          {/* 📁 1. 檢視與分層控制（互斥展開） */}
          <div className="eye-folder">
            <button
              type="button"
              className={`eye-folder__head ${activeFolder === 'view' ? 'eye-folder__head--open' : ''}`}
              onClick={() => toggleFolder('view')}
            >
              <span>📁 檢視與分層</span>
              <span>{activeFolder === 'view' ? '▾' : '▸'}</span>
            </button>

            {activeFolder === 'view' && (
              <div className="eye-folder__body">
                {/* 視角切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">視角切換</div>
                  <div className="eye-btn-row">
                    {VIEW_MODES.map((vm) => (
                      <button
                        key={vm.mode}
                        type="button"
                        className={`eye-chip ${viewMode === vm.mode ? 'eye-chip--active' : ''}`}
                        onClick={() => setViewMode(vm.mode)}
                      >
                        {vm.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 行星切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">行星切換</div>
                  <div className="eye-btn-row eye-btn-row--wrap">
                    {PLANET_TOGGLE_ITEMS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className={`eye-chip ${planetToggles[item.key] ? 'eye-chip--active' : ''}`}
                        onClick={() => togglePlanet(item.key)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 四箭頭切換 */}
                <div className="eye-section">
                  <div className="eye-section__label">四箭頭顯示</div>
                  <div className="eye-btn-row">
                    {VARIABLE_LEVELS.map((v) => (
                      <button
                        key={v.level}
                        type="button"
                        className={`eye-chip ${variableDetailLevel === v.level ? 'eye-chip--active' : ''}`}
                        onClick={() => setVariableDetailLevel(v.level)}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 立體中心環切換 (checkbox) */}
                <label className="eye-checkbox">
                  <input
                    type="checkbox"
                    checked={showCenterMarkerRing}
                    onChange={toggleCenterMarkerRing}
                  />
                  <span>顯示外環 64 顆立體中心環</span>
                </label>

                {/* 人類設計冰山滾軸同步選擇 */}
                <div className="eye-section">
                  <div className="eye-section__label">
                    <span>人類設計冰山</span>
                    <b>
                      0{icebergLevel}{' '}
                      {ICEBERG_LEVELS.find((m) => m.level === icebergLevel)?.shortLabel ?? ''}
                    </b>
                  </div>
                  <input
                    type="range"
                    className="hd-var-slider"
                    min={1}
                    max={7}
                    step={1}
                    value={Math.max(1, icebergLevel)}
                    onChange={(e) => setIcebergLevel(Number(e.target.value) as IcebergLevel)}
                    aria-label="人類設計冰山層級"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 📁 2. 前端調色盤（互斥展開） */}
          <div className="eye-folder">
            <button
              type="button"
              className={`eye-folder__head ${activeFolder === 'palette' ? 'eye-folder__head--open' : ''}`}
              onClick={() => toggleFolder('palette')}
            >
              <span>📁 前端調色盤</span>
              <span>{activeFolder === 'palette' ? '▾' : '▸'}</span>
            </button>

            {activeFolder === 'palette' && (
              <div className="eye-folder__body">
                <div className="eye-palette-grid">
                  {QUICK_PALETTE_ITEMS.map((item) => {
                    const val = String(config[item.key] ?? '#ffffff');
                    return (
                      <label key={item.key} className="eye-color-item">
                        <input
                          type="color"
                          value={val}
                          onChange={(e) =>
                            setConfig({ [item.key]: e.target.value } as Partial<SceneConfig>)
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="eye-reset-btn"
                  onClick={resetPalette}
                >
                  ↩️ 重設預設配色
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
