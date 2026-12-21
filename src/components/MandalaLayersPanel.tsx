/**
 * 終極曼陀羅十層分層控制面板（參-1）＋ 畫質檔位切換（壹-11）
 *
 * - 4 組一鍵預設：終極 100%、基礎曼陀羅、市面 5% 冰山（暗掉外圍 95% 深度結構）、極簡人體圖
 * - 10 層顯隱開關與外環上下自訂排序（預設由外到內：鹼基 → 神格 → 八卦 → 中心環 → 象限 → 卦象 → 閘門數字 → 星座 → 星體 → 四箭頭）
 */
import {
  GraphicsQualityMode,
  MANDALA_LAYER_META,
  MandalaPresetId,
  useMandalaLayersStore,
} from '../store/useMandalaLayersStore';

const PRESET_BUTTONS: Array<{
  id: Exclude<MandalaPresetId, 'custom'>;
  label: string;
  title: string;
}> = [
  { id: 'ultimate', label: '終極 100%', title: '全 10 層終極曼陀羅完整展開' },
  { id: 'basic', label: '基礎曼陀羅', title: '卦象＋閘門數字＋星座＋星體＋四箭頭＋人體圖' },
  {
    id: 'iceberg',
    label: '5% 冰山',
    title: '市面常見教學範圍：將外圍 95% 深度曼陀羅暗化淡出，突顯深度反差',
  },
  { id: 'minimal', label: '極簡人體圖', title: '收起全部外環，僅留中央人體圖' },
];

const QUALITY_MODES: Array<{ id: GraphicsQualityMode; label: string }> = [
  { id: 'auto', label: '自動 DPR' },
  { id: 'high', label: '高畫質' },
  { id: 'eco', label: '省電' },
];

export function MandalaLayersPanel() {
  const order = useMandalaLayersStore((s) => s.order);
  const visibility = useMandalaLayersStore((s) => s.visibility);
  const activePreset = useMandalaLayersStore((s) => s.activePreset);
  const icebergDimMode = useMandalaLayersStore((s) => s.icebergDimMode);
  const graphicsQuality = useMandalaLayersStore((s) => s.graphicsQuality);
  const toggleLayer = useMandalaLayersStore((s) => s.toggleLayer);
  const moveLayer = useMandalaLayersStore((s) => s.moveLayer);
  const applyPreset = useMandalaLayersStore((s) => s.applyPreset);
  const resetOrder = useMandalaLayersStore((s) => s.resetOrder);
  const setGraphicsQuality = useMandalaLayersStore((s) => s.setGraphicsQuality);

  const ringCount = order.filter((id) => MANDALA_LAYER_META[id].isRingBand).length;

  return (
    <details className="hd-panel-group hd-details" open>
      <summary className="hd-details__summary">
        <span>曼陀羅十層分層</span>
        <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>
          {icebergDimMode
            ? '5% 冰山反差'
            : `${order.filter((id) => visibility[id]).length}/10 層`}
        </span>
      </summary>

      <div className="hd-details__body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* 4 組一鍵預設 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 5,
          }}
        >
          {PRESET_BUTTONS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.title}
              className={`hd-seg-btn ${activePreset === p.id ? 'hd-seg-btn--active' : ''}`}
              style={{ padding: '5px 6px', fontSize: '0.76rem' }}
              onClick={() => applyPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* 10 層清單（由外到內）＋ 上下重排 */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            maxHeight: 230,
            overflowY: 'auto',
            paddingRight: 2,
          }}
        >
          {order.map((id, idx) => {
            const meta = MANDALA_LAYER_META[id];
            const checked = visibility[id];
            const canMoveUp = meta.isRingBand && idx > 0;
            const canMoveDown = meta.isRingBand && idx < ringCount - 1;
            return (
              <div
                key={id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '3px 6px',
                  borderRadius: 6,
                  background: checked ? 'rgba(148, 163, 184, 0.12)' : 'transparent',
                  fontSize: '0.78rem',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                    flex: 1,
                    opacity: checked ? 1 : 0.56,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleLayer(id)}
                    style={{ margin: 0, cursor: 'pointer' }}
                  />
                  <span>{meta.label}</span>
                </label>

                {meta.isRingBand ? (
                  <span style={{ display: 'inline-flex', gap: 2 }}>
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={() => moveLayer(id, -1)}
                      title="往外移一層"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        cursor: canMoveUp ? 'pointer' : 'default',
                        opacity: canMoveUp ? 0.78 : 0.22,
                        padding: '0 3px',
                        fontSize: '0.72rem',
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={() => moveLayer(id, 1)}
                      title="往內移一層"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        cursor: canMoveDown ? 'pointer' : 'default',
                        opacity: canMoveDown ? 0.78 : 0.22,
                        padding: '0 3px',
                        fontSize: '0.72rem',
                      }}
                    >
                      ↓
                    </button>
                  </span>
                ) : (
                  <span style={{ fontSize: '0.68rem', opacity: 0.45 }}>內核</span>
                )}
              </div>
            );
          })}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '3px 6px',
              fontSize: '0.74rem',
              opacity: 0.65,
            }}
          >
            <span>核心：中央人體圖（常駐）</span>
            <button
              type="button"
              onClick={resetOrder}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                textDecoration: 'underline',
                cursor: 'pointer',
                fontSize: '0.72rem',
                padding: 0,
              }}
            >
              重設順序
            </button>
          </div>
        </div>

        {/* 畫質 / 動態降 DPR 檔位 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span style={{ fontSize: '0.74rem', opacity: 0.75 }}>3D 畫質</span>
          <div style={{ display: 'inline-flex', gap: 4 }}>
            {QUALITY_MODES.map((q) => (
              <button
                key={q.id}
                type="button"
                className={`hd-seg-btn ${graphicsQuality === q.id ? 'hd-seg-btn--active' : ''}`}
                style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                onClick={() => setGraphicsQuality(q.id)}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}
