/**
 * 01 市面人類圖 & 02 Zen HD 專用 2D 平面人體圖視圖
 *
 * - 01 市面人類圖：2D 平面人體圖（純箭頭）＋左右 Design/Personality 13 星體欄 ＋ 右側(桌機)/下方(手機)市面主屬性表（全套市面版術語、不含四箭頭表格）
 * - 02 Zen HD：2D 平面人體圖 ＋ 左右兩側純文字（左側：能量區塊；右側：模式）
 * - 03 卦象與閘門起自動切入 3D 立體人體圖＋動態曼陀羅
 */
import { useChartsStore } from '../store/useChartsStore';
import { useViewStore } from '../store/useViewStore';
import { useDisplayDerived } from '../store/chartSelectors';
import {
  PLANET_ORDER_CORE,
  PLANET_SYMBOLS,
  PlanetaryActivation,
  TERM_MAP,
} from '../engine/hdCalculator';
import { BodyGraph2DSvg } from './BodyGraph2DSvg';

const MARKET_TERM_MAP: Record<string, string> = {
  Manifestor: '顯示者',
  Generator: '生產者',
  'Manifesting Generator': '顯示生產者',
  Projector: '投射者',
  Reflector: '反映者',
  'No Definition': '無定義',
  'Single Definition': '一分人',
  'Split Definition': '二分人',
  'Triple Split Definition': '三分人',
  'Quadruple Split Definition': '四分人',
  'Emotional - Solar Plexus': '情緒型權威',
  Sacral: '薦骨型權威',
  Splenic: '直覺型權威',
  Ego: '意志力型權威',
  'Self Projected': '自我投射型權威',
  Mental: '環境型權威',
  Lunar: '月亮型權威',
  None: '無內在權威',
  'To Inform': '告知',
  'To Respond - Generator': '等待回應',
  'To Respond - Manifesting Generator': '等待回應並告知',
  'Wait for the Invitation': '等待被邀請',
  'Wait a Lunar Cycle': '等待一個月亮週期',
};

const MARKET_NOT_SELF_MAP: Record<string, string> = {
  Manifestor: '憤怒',
  Generator: '挫敗',
  'Manifesting Generator': '挫敗',
  Projector: '苦澀',
  Reflector: '失望',
};

function toMarketCrossName(crossZh: string): string {
  return crossZh
    .replace(/^個人主題之/, '右角度交叉之')
    .replace(/^固定主題之/, '並列交叉之')
    .replace(/^人際主題之/, '左角度交叉之');
}

function getFixingMark(state: PlanetaryActivation['fixingState']): string {
  if (state === 'Exalted') return '▲';
  if (state === 'Detriment') return '▼';
  if (state === 'Both') return '★';
  return '';
}

export function IcebergFlat2DView() {
  const icebergLevel = useViewStore((s) => s.icebergLevel);
  const viewMode = useViewStore((s) => s.viewMode);
  const chart = useChartsStore((s) => s.chart);
  const { derived } = useDisplayDerived();

  const showDesign = viewMode === 0 || viewMode === 1;
  const showPersonality = viewMode === 1 || viewMode === 2;

  if (icebergLevel === 2) {
    const defText = derived ? TERM_MAP[derived.Definition] || derived.Definition : '—';
    const modeText = derived ? TERM_MAP[derived.Mode] || derived.Mode : '—';

    return (
      <div className="iceberg-2d-stage iceberg-2d-stage--zen" aria-label="Zen HD 2D 視圖">
        <div className="zen-2d-layout">
          <div className="zen-2d-side zen-2d-side--left">
            <span className="zen-2d-side__label">能量區塊</span>
            <strong className="zen-2d-side__val">{defText}</strong>
          </div>

          <div className="zen-2d-graph-wrap">
            <BodyGraph2DSvg className="zen-2d-graph" />
          </div>

          <div className="zen-2d-side zen-2d-side--right">
            <span className="zen-2d-side__label">模式</span>
            <strong className="zen-2d-side__val">{modeText}</strong>
          </div>
        </div>
      </div>
    );
  }

  // 01 市面人類圖：2D 平面人體圖（純箭頭）＋左右星體欄＋右側/下方市面主屬性表（無四箭頭表格）
  const titleText = chart.name === '當下流日' ? '當下流日' : `${chart.name}的人類圖`;
  const typeText = derived ? MARKET_TERM_MAP[derived.Type] || derived.Type : '—';
  const profileText = derived ? derived.Profile.replace(/\s+/g, '') : '—';
  const defText = derived ? MARKET_TERM_MAP[derived.Definition] || derived.Definition : '—';
  const authText = derived ? MARKET_TERM_MAP[derived.Authority] || derived.Authority : '—';
  const strategyText = derived ? MARKET_TERM_MAP[derived.Strategy] || derived.Strategy : '—';
  const notSelfText = derived ? MARKET_NOT_SELF_MAP[derived.Type] || '—' : '—';
  const crossText = derived ? toMarketCrossName(derived.CrossChinese) : '—';

  return (
    <div className="iceberg-2d-stage iceberg-2d-stage--market" aria-label="市面人類圖 2D 視圖">
      <div className="market-2d-layout">
        {/* 左側／上方：Design 欄 + 2D 人體圖（純箭頭） + Personality 欄 */}
        <div className="market-2d-chart-pane">
          <div className="market-2d-graph-row">
            {showDesign && chart.design && (
              <div className="market-2d-col market-2d-col--design">
                <div className="market-2d-col__head">Design</div>
                {PLANET_ORDER_CORE.map((body) => {
                  const act = chart.design![body];
                  if (!act) return null;
                  const fix = getFixingMark(act.fixingState);
                  return (
                    <div key={`m2d-d-${body}`} className="market-2d-col__row">
                      <span className="market-2d-col__sym">{PLANET_SYMBOLS[body]}</span>
                      <span className="market-2d-col__val">
                        {act.gate}.{act.line}
                      </span>
                      <span className="market-2d-col__fix">{fix}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="market-2d-svg-wrap">
              <BodyGraph2DSvg className="market-2d-svg" overrideVariableDetailLevel={1} />
            </div>

            {showPersonality && chart.personality && (
              <div className="market-2d-col market-2d-col--personality">
                <div className="market-2d-col__head">Personality</div>
                {PLANET_ORDER_CORE.map((body) => {
                  const act = chart.personality![body];
                  if (!act) return null;
                  const fix = getFixingMark(act.fixingState);
                  return (
                    <div key={`m2d-p-${body}`} className="market-2d-col__row">
                      <span className="market-2d-col__fix">{fix}</span>
                      <span className="market-2d-col__val">
                        {act.gate}.{act.line}
                      </span>
                      <span className="market-2d-col__sym">{PLANET_SYMBOLS[body]}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="market-2d-caption">{titleText}</div>
        </div>

        {/* 右側（電腦版）／下方（手機版）：市面主屬性表（全套市面版術語、不含四箭頭表） */}
        <div className="market-2d-table-pane">
          <h2 className="market-2d-table-title">{titleText}</h2>
          <table className="market-2d-table">
            <tbody>
              <tr className="market-2d-table__head-row">
                <th>類型</th>
                <th>人生角色</th>
                <th>定義</th>
              </tr>
              <tr className="market-2d-table__val-row">
                <td>{typeText}</td>
                <td>{profileText}</td>
                <td>{defText}</td>
              </tr>
              <tr className="market-2d-table__head-row">
                <th>內在權威</th>
                <th>策略</th>
                <th>非自己主題</th>
              </tr>
              <tr className="market-2d-table__val-row">
                <td>{authText}</td>
                <td>{strategyText}</td>
                <td>{notSelfText}</td>
              </tr>
              <tr className="market-2d-table__head-row">
                <th colSpan={3}>輪迴交叉</th>
              </tr>
              <tr className="market-2d-table__val-row">
                <td colSpan={3}>{crossText}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
