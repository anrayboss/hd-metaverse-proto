import { useCallback, useEffect, useRef, useState } from 'react';

type ScopeKey = 'all' | 'mobile';
type PseudoState = 'normal' | 'hover' | 'active';
type RuleMap = Record<string, { all?: Record<string, string>; mobile?: Record<string, string> }>;

interface PropDef {
  prop: string;
  label: string;
  group: '文字' | '間距與尺寸' | '外觀';
  type: 'text' | 'color' | 'select';
  options?: Array<string | { label: string; value: string }>;
  placeholder?: string;
}

const CORE_PROPS: PropDef[] = [
  {
    prop: 'font-family',
    label: '字體 font-family',
    group: '文字',
    type: 'select',
    options: [
      { label: '(目前預設)', value: '' },
      { label: '襯線體 (Noto Serif TC)', value: "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif" },
      { label: '黑體 (Noto Sans TC)', value: "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', sans-serif" },
    ],
  },
  { prop: 'font-size', label: '字級 font-size', group: '文字', type: 'text', placeholder: '16px' },
  {
    prop: 'font-weight',
    label: '字重 font-weight',
    group: '文字',
    type: 'select',
    options: ['', '400', '500', '600', '700', '800'],
  },
  { prop: 'letter-spacing', label: '字距 letter-spacing', group: '文字', type: 'text', placeholder: '0.04em' },
  { prop: 'line-height', label: '行高 line-height', group: '文字', type: 'text', placeholder: '1.5' },
  { prop: 'color', label: '文字色 color', group: '文字', type: 'color' },
  {
    prop: 'text-align',
    label: '對齊 text-align',
    group: '文字',
    type: 'select',
    options: ['', 'left', 'center', 'right'],
  },
  { prop: 'padding', label: '內距 padding', group: '間距與尺寸', type: 'text', placeholder: '12px 16px' },
  { prop: 'margin', label: '外距 margin', group: '間距與尺寸', type: 'text', placeholder: '0 auto' },
  { prop: 'gap', label: '子項間距 gap', group: '間距與尺寸', type: 'text', placeholder: '10px' },
  { prop: 'width', label: '寬度 width', group: '間距與尺寸', type: 'text', placeholder: 'auto' },
  { prop: 'height', label: '高度 height', group: '間距與尺寸', type: 'text', placeholder: 'auto' },
  { prop: 'background-color', label: '背景色 background', group: '外觀', type: 'color' },
  { prop: 'border', label: '邊框 border', group: '外觀', type: 'text', placeholder: '1px solid #ddd' },
  { prop: 'border-radius', label: '圓角 border-radius', group: '外觀', type: 'text', placeholder: '12px' },
  { prop: 'box-shadow', label: '陰影 box-shadow', group: '外觀', type: 'text', placeholder: 'none' },
  { prop: 'opacity', label: '透明度 opacity', group: '外觀', type: 'text', placeholder: '1' },
];

const EDITOR_ATTR = 'data-dev-css-editor';

function isEditorElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (cur.hasAttribute(EDITOR_ATTR)) return true;
    cur = cur.parentElement;
  }
  return false;
}

function rgbToHex(rgb: string): string {
  const m = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return '#000000';
  const toHex = (n: string) => Number(n).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function buildSelector(el: Element): string {
  if (el.id && !el.id.startsWith('__')) {
    return `#${CSS.escape(el.id)}`;
  }
  const classes = Array.from(el.classList).filter(
    (c) => c && !c.startsWith('mandala-wave') && !c.startsWith('landing-overlay--')
  );
  if (classes.length > 0) {
    const primary = `.${classes.slice(0, 2).map((c) => CSS.escape(c)).join('.')}`;
    return primary;
  }
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (parent && parent.classList.length > 0) {
    return `.${CSS.escape(parent.classList[0])} > ${tag}`;
  }
  return tag;
}

function generateCssText(rules: RuleMap): string {
  const desktopBlocks: string[] = [];
  const mobileBlocks: string[] = [];

  for (const [selector, scopes] of Object.entries(rules)) {
    if (scopes.all && Object.keys(scopes.all).length > 0) {
      const decls = Object.entries(scopes.all)
        .filter(([, v]) => v.trim() !== '')
        .map(([k, v]) => `  ${k}: ${v.trim()} !important;`)
        .join('\n');
      if (decls) desktopBlocks.push(`${selector} {\n${decls}\n}`);
    }
    if (scopes.mobile && Object.keys(scopes.mobile).length > 0) {
      const decls = Object.entries(scopes.mobile)
        .filter(([, v]) => v.trim() !== '')
        .map(([k, v]) => `    ${k}: ${v.trim()} !important;`)
        .join('\n');
      if (decls) mobileBlocks.push(`  ${selector} {\n${decls}\n  }`);
    }
  }

  let css = desktopBlocks.join('\n\n');
  if (mobileBlocks.length > 0) {
    css += `${css ? '\n\n' : ''}@media (max-width: 640px) {\n${mobileBlocks.join('\n\n')}\n}`;
  }
  return css;
}

export function DevCssEditor() {
  const [inspecting, setInspecting] = useState(false);
  const [hoverRect, setHoverRect] = useState<{ top: number; left: number; width: number; height: number; label: string } | null>(null);
  const [selectedEl, setSelectedEl] = useState<Element | null>(null);
  const [selector, setSelector] = useState('');
  const [originalText, setOriginalText] = useState('');
  const [editedText, setEditedText] = useState('');
  const [canEditText, setCanEditText] = useState(false);
  const [scope, setScope] = useState<ScopeKey>('all');
  const [pseudoState, setPseudoState] = useState<PseudoState>('normal');
  const [isButtonEl, setIsButtonEl] = useState(false);
  const [rules, setRules] = useState<RuleMap>({});
  const [computed, setComputed] = useState<Record<string, string>>({});
  const [customProp, setCustomProp] = useState('');
  const [customVal, setCustomVal] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [panelPos, setPanelPos] = useState({ x: 20, y: 72 });
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  // 啟動時從本機 Vite dev API 載入既有覆寫規則
  useEffect(() => {
    fetch('/__dev-css-editor/rules')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.rules && typeof data.rules === 'object') {
          setRules(data.rules);
        }
      })
      .catch(() => {});
  }, []);

  // 即時將 rules 寫入頁面的 live <style> 預覽
  useEffect(() => {
    let styleEl = document.getElementById('__dev-css-live') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = '__dev-css-live';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = generateCssText(rules);
  }, [rules]);

  const readComputedFor = useCallback((el: Element) => {
    const cs = window.getComputedStyle(el);
    const snap: Record<string, string> = {};
    for (const def of CORE_PROPS) {
      snap[def.prop] = cs.getPropertyValue(def.prop).trim();
    }
    setComputed(snap);

    const tag = el.tagName.toLowerCase();
    const isFormOrSvg = ['input', 'textarea', 'select', 'svg', 'path', 'circle', 'line', 'g'].includes(tag);
    const rawText = (el.textContent ?? '').trim();
    const editable = !isFormOrSvg && rawText.length > 0 && rawText.length <= 200 && el.children.length === 0;
    setCanEditText(editable);
    setOriginalText(editable ? rawText : '');
    setEditedText(editable ? rawText : '');
    setIsButtonEl(tag === 'button' || el.classList.contains('btn'));
    setPseudoState('normal');
  }, []);

  // 選取模式：滑鼠懸停高亮＋攔截點擊選取物件＋Esc 退出
  useEffect(() => {
    if (!inspecting) {
      setHoverRect(null);
      return;
    }

    const onMove = (e: MouseEvent) => {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!target || isEditorElement(target)) {
        setHoverRect(null);
        return;
      }
      const rect = target.getBoundingClientRect();
      setHoverRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        label: `${buildSelector(target)} (${Math.round(rect.width)}×${Math.round(rect.height)})`,
      });
    };

    const onClick = (e: MouseEvent) => {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!target || isEditorElement(target)) return;
      e.preventDefault();
      e.stopPropagation();
      setSelectedEl(target);
      setSelector(buildSelector(target));
      readComputedFor(target);
      setInspecting(false);
      setHoverRect(null);
      setStatusMsg('');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspecting(false);
        setHoverRect(null);
      }
    };

    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [inspecting, readComputedFor]);

  // 面板拖曳
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      setPanelPos({
        x: Math.max(8, Math.min(window.innerWidth - 320, e.clientX - dragRef.current.dx)),
        y: Math.max(8, Math.min(window.innerHeight - 120, e.clientY - dragRef.current.dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const effectiveSelector =
    pseudoState === 'normal' ? selector : `${selector}:${pseudoState}`;
  const currentDecls = rules[effectiveSelector]?.[scope] ?? {};

  const updatePropsBatch = (updates: Record<string, string>, targetSelector = effectiveSelector) => {
    if (!targetSelector.trim()) return;
    setRules((prev) => {
      const next: RuleMap = { ...prev };
      const selObj = { ...(next[targetSelector] ?? {}) };
      const scopeObj = { ...(selObj[scope] ?? {}) };
      for (const [prop, value] of Object.entries(updates)) {
        if (value === '') {
          delete scopeObj[prop];
        } else {
          scopeObj[prop] = value;
        }
      }
      selObj[scope] = scopeObj;
      next[targetSelector] = selObj;
      return next;
    });
    setStatusMsg('尚未儲存（即時預覽中）');
  };

  const updateProp = (prop: string, value: string) => {
    updatePropsBatch({ [prop]: value });
  };

  const applyAlign = (dir: 'left' | 'center' | 'right') => {
    const justify = dir === 'left' ? 'flex-start' : dir === 'right' ? 'flex-end' : 'center';
    updatePropsBatch({ 'text-align': dir, 'justify-content': justify });
  };

  const applyButtonVariant = (variant: 'primary' | 'ghost') => {
    if (variant === 'primary') {
      updatePropsBatch(
        {
          background: 'linear-gradient(135deg, #ea580c, #c2410c)',
          'background-color': '#ea580c',
          'border-color': 'rgba(255, 214, 175, 0.45)',
          color: '#fff5ea',
          'box-shadow': '0 4px 18px rgba(234, 88, 12, 0.36)',
        },
        selector
      );
    } else {
      updatePropsBatch(
        {
          background: 'rgba(255, 214, 175, 0.06)',
          'background-color': 'rgba(255, 214, 175, 0.06)',
          'border-color': 'rgba(255, 214, 175, 0.24)',
          color: '#fff0dc',
          'box-shadow': 'none',
        },
        selector
      );
    }
  };

  const handleSave = async () => {
    setStatusMsg('儲存中…');
    try {
      const msgs: string[] = [];

      // 1. 儲存 CSS 覆寫到 src/styles.overrides.css
      const res = await fetch('/__dev-css-editor/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'CSS 寫入失敗');
      msgs.push('CSS 已寫入');

      // 2. 若有修改文字內容，同步寫回對應原始碼檔案
      if (canEditText && editedText.trim() && editedText.trim() !== originalText) {
        const tRes = await fetch('/__dev-css-editor/save-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ oldText: originalText, newText: editedText.trim() }),
        });
        const tData = await tRes.json();
        if (!tRes.ok || !tData.ok) {
          throw new Error(tData.error || '文字寫入失敗');
        }
        setOriginalText(editedText.trim());
        msgs.push(`文字已更新至 ${tData.file}`);
      }

      setStatusMsg(`✅ ${msgs.join('、')}`);
    } catch (err) {
      setStatusMsg(`❌ ${err instanceof Error ? err.message : '儲存失敗'}`);
    }
  };

  const handleResetSelector = () => {
    if (!effectiveSelector) return;
    setRules((prev) => {
      const next = { ...prev };
      const selObj = { ...(next[effectiveSelector] ?? {}) };
      delete selObj[scope];
      if (!selObj.all && !selObj.mobile) {
        delete next[effectiveSelector];
      } else {
        next[effectiveSelector] = selObj;
      }
      return next;
    });
    setStatusMsg(`已還原 ${effectiveSelector} 設定（記得按儲存）`);
  };

  const handleCopyCss = async () => {
    const css = generateCssText({ [effectiveSelector]: rules[effectiveSelector] ?? {} });
    try {
      await navigator.clipboard.writeText(css || `/* ${effectiveSelector} 尚未有修改 */`);
      setStatusMsg('📋 已複製此區塊 CSS');
    } catch {
      setStatusMsg('複製失敗');
    }
  };

  const handleSelectParent = () => {
    if (!selectedEl?.parentElement || selectedEl.parentElement === document.body) return;
    const parent = selectedEl.parentElement;
    setSelectedEl(parent);
    setSelector(buildSelector(parent));
    readComputedFor(parent);
  };

  const extraCustomEntries = Object.entries(currentDecls).filter(
    ([prop]) => !CORE_PROPS.some((d) => d.prop === prop)
  );

  return (
    <>
      {/* 浮動啟動按鈕（右下角，僅本機 DEV 模式可見） */}
      <button
        type="button"
        {...{ [EDITOR_ATTR]: 'true' }}
        onClick={() => setInspecting((v) => !v)}
        style={{
          position: 'fixed',
          right: 14,
          bottom: 74,
          zIndex: 999998,
          padding: '8px 13px',
          borderRadius: 999,
          border: inspecting ? '1px solid #fb923c' : '1px solid rgba(255,255,255,0.25)',
          background: inspecting ? '#c2410c' : 'rgba(15, 23, 42, 0.86)',
          color: '#fff',
          fontSize: 13,
          fontWeight: 700,
          cursor: 'pointer',
          boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
          backdropFilter: 'blur(8px)',
        }}
        title="開啟本機 CSS 視覺化編輯模式（Esc 退出）"
      >
        {inspecting ? '🎯 點擊物件編輯 (Esc)' : '🎨 CSS 編輯'}
      </button>

      {/* 滑鼠懸停物件高亮框 */}
      {inspecting && hoverRect && (
        <div
          {...{ [EDITOR_ATTR]: 'true' }}
          style={{
            position: 'fixed',
            top: hoverRect.top,
            left: hoverRect.left,
            width: hoverRect.width,
            height: hoverRect.height,
            border: '2px solid #f97316',
            background: 'rgba(249, 115, 22, 0.12)',
            pointerEvents: 'none',
            zIndex: 999997,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: hoverRect.top > 28 ? -24 : 2,
              left: 0,
              padding: '2px 7px',
              borderRadius: 4,
              background: '#c2410c',
              color: '#fff',
              fontSize: 11,
              fontFamily: 'monospace',
              whiteSpace: 'nowrap',
            }}
          >
            {hoverRect.label}
          </div>
        </div>
      )}

      {/* CSS 編輯浮動面板 */}
      {selectedEl && (
        <aside
          {...{ [EDITOR_ATTR]: 'true' }}
          style={{
            position: 'fixed',
            left: panelPos.x,
            top: panelPos.y,
            width: 316,
            maxHeight: '78vh',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.16)',
            background: 'rgba(17, 24, 39, 0.94)',
            color: '#f8fafc',
            boxShadow: '0 18px 48px rgba(0,0,0,0.48)',
            backdropFilter: 'blur(14px)',
            zIndex: 999999,
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: 12.5,
            overflow: 'hidden',
          }}
        >
          {/* 標題列（可拖曳） */}
          <div
            onMouseDown={(e) => {
              dragRef.current = { dx: e.clientX - panelPos.x, dy: e.clientY - panelPos.y };
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderBottom: '1px solid rgba(255,255,255,0.1)',
              cursor: 'grab',
              userSelect: 'none',
              background: 'rgba(255,255,255,0.04)',
            }}
          >
            <strong style={{ fontSize: 13 }}>🎨 DEV CSS 編輯器</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={handleSelectParent}
                style={miniBtnStyle}
                title="改選上一層父元素"
              >
                ⬆️ 父層
              </button>
              <button
                type="button"
                onClick={() => setInspecting(true)}
                style={miniBtnStyle}
                title="重選其他物件"
              >
                🎯 重選
              </button>
              <button
                type="button"
                onClick={() => setSelectedEl(null)}
                style={miniBtnStyle}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Selector 與裝置範圍切換 */}
          <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
              placeholder="CSS selector"
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(0,0,0,0.35)',
                color: '#fdba74',
                fontFamily: 'monospace',
                fontSize: 12,
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => setScope('all')}
                style={{
                  ...scopeBtnStyle,
                  background: scope === 'all' ? '#c2410c' : 'rgba(255,255,255,0.08)',
                }}
              >
                🌐 全部裝置
              </button>
              <button
                type="button"
                onClick={() => setScope('mobile')}
                style={{
                  ...scopeBtnStyle,
                  background: scope === 'mobile' ? '#c2410c' : 'rgba(255,255,255,0.08)',
                }}
              >
                📱 僅手機 ≤640px
              </button>
            </div>
            {/* 狀態切換：一般 / Hover 懸停 / Active 長按特效 */}
            <div style={{ display: 'flex', gap: 5 }}>
              {(
                [
                  ['normal', '✨ 一般'],
                  ['hover', '🖱️ Hover'],
                  ['active', '👇 長按'],
                ] as Array<[PseudoState, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPseudoState(st)}
                  style={{
                    ...scopeBtnStyle,
                    fontSize: 11,
                    background: pseudoState === st ? '#ea580c' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 屬性編輯區 */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* 若選中按鈕，提供 Primary / Ghost 一鍵切換與 Hover / 長按特效預設 */}
            {isButtonEl && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fdba74', letterSpacing: '0.06em' }}>
                  🔘 按鈕樣式與互動特效
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => applyButtonVariant('primary')}
                    style={{ ...miniBtnStyle, flex: 1, background: 'rgba(234,88,12,0.35)', borderColor: '#fb923c' }}
                  >
                    🟠 Primary 主按鈕
                  </button>
                  <button
                    type="button"
                    onClick={() => applyButtonVariant('ghost')}
                    style={{ ...miniBtnStyle, flex: 1 }}
                  >
                    ▫️ Ghost 次按鈕
                  </button>
                </div>
                {pseudoState === 'hover' && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() =>
                        updatePropsBatch({
                          transform: 'translateY(-2px)',
                          'box-shadow': '0 6px 22px rgba(249, 115, 22, 0.45)',
                          'border-color': 'rgba(255, 224, 190, 0.78)',
                        })
                      }
                      style={miniBtnStyle}
                    >
                      ✨ 浮起發光
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePropsBatch({ filter: 'brightness(1.14)' })}
                      style={miniBtnStyle}
                    >
                      💡 提亮
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePropsBatch({ transform: 'scale(1.03)' })}
                      style={miniBtnStyle}
                    >
                      🔍 微放大
                    </button>
                  </div>
                )}
                {pseudoState === 'active' && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => updatePropsBatch({ transform: 'scale(0.96)' })}
                      style={miniBtnStyle}
                    >
                      👇 輕壓縮放
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePropsBatch({
                          transform: 'scale(0.93)',
                          filter: 'brightness(0.9)',
                        })
                      }
                      style={miniBtnStyle}
                    >
                      💥 深壓回彈
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 快捷文字水平對齊（同時支援一般區塊與 Flex 容器） */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ fontSize: 11.5, color: '#cbd5e1' }}>水平對齊</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(
                  [
                    ['left', '⬅️ 左'],
                    ['center', '↔️ 中'],
                    ['right', '➡️ 右'],
                  ] as const
                ).map(([dir, label]) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => applyAlign(dir)}
                    style={{
                      ...miniBtnStyle,
                      background: currentDecls['text-align'] === dir ? '#c2410c' : 'rgba(255,255,255,0.08)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {/* 若選中純文字元素，可直接編輯文字內容並寫回原碼 */}
            {canEditText && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fdba74', letterSpacing: '0.06em' }}>
                  ✏️ 文字內容（按儲存同步寫回原碼）
                </div>
                <textarea
                  rows={2}
                  value={editedText}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setEditedText(nextVal);
                    if (selectedEl) selectedEl.textContent = nextVal;
                    setStatusMsg('文字已即時預覽（記得按儲存）');
                  }}
                  style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.4 }}
                />
              </div>
            )}

            {(['文字', '間距與尺寸', '外觀'] as const).map((group) => (
              <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.06em' }}>
                  {group}
                </div>
                {CORE_PROPS.filter((d) => d.group === group).map((def) => {
                  const val = currentDecls[def.prop] ?? '';
                  const compVal = computed[def.prop] ?? '';
                  return (
                    <label
                      key={def.prop}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '112px 1fr',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 11.5, color: val ? '#fdba74' : '#cbd5e1' }}>
                        {def.label.split(' ')[0]}
                      </span>
                      {def.type === 'select' ? (
                        <select
                          value={val}
                          onChange={(e) => updateProp(def.prop, e.target.value)}
                          style={inputStyle}
                        >
                          {def.options?.map((opt) => {
                            const optVal = typeof opt === 'string' ? opt : opt.value;
                            const optLabel =
                              typeof opt === 'string'
                                ? opt || `(目前: ${compVal || '預設'})`
                                : optVal === ''
                                  ? `(目前: ${compVal ? compVal.split(',')[0].replace(/['"]/g, '') : '預設'})`
                                  : opt.label;
                            return (
                              <option key={optVal} value={optVal} style={{ background: '#111827', color: '#fff' }}>
                                {optLabel}
                              </option>
                            );
                          })}
                        </select>
                      ) : def.type === 'color' ? (
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <input
                            type="color"
                            value={val.startsWith('#') && val.length === 7 ? val : rgbToHex(compVal)}
                            onChange={(e) => updateProp(def.prop, e.target.value)}
                            style={{ width: 28, height: 26, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                          />
                          <input
                            type="text"
                            value={val}
                            placeholder={compVal || '#ffffff'}
                            onChange={(e) => updateProp(def.prop, e.target.value)}
                            style={{ ...inputStyle, flex: 1 }}
                          />
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={val}
                          placeholder={compVal || def.placeholder}
                          onChange={(e) => updateProp(def.prop, e.target.value)}
                          style={inputStyle}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            ))}

            {/* 任意自訂 CSS 屬性 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>任意自訂 CSS 屬性</div>
              {extraCustomEntries.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <code style={{ fontSize: 11, color: '#fdba74', width: 98, overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}</code>
                  <input
                    value={v}
                    onChange={(e) => updateProp(k, e.target.value)}
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  <button type="button" onClick={() => updateProp(k, '')} style={miniBtnStyle}>
                    ✕
                  </button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  placeholder="屬性如 transform"
                  value={customProp}
                  onChange={(e) => setCustomProp(e.target.value)}
                  style={{ ...inputStyle, width: 108 }}
                />
                <input
                  placeholder="數值如 scale(1.05)"
                  value={customVal}
                  onChange={(e) => setCustomVal(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!customProp.trim() || !customVal.trim()) return;
                    updateProp(customProp.trim(), customVal.trim());
                    setCustomProp('');
                    setCustomVal('');
                  }}
                  style={miniBtnStyle}
                >
                  ＋
                </button>
              </div>
            </div>
          </div>

          {/* 底部動作列 */}
          <div
            style={{
              padding: '10px 12px',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(0,0,0,0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {statusMsg && (
              <div style={{ fontSize: 11.5, color: statusMsg.startsWith('❌') ? '#fca5a5' : '#fde68a' }}>
                {statusMsg}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={handleSave}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#ea580c',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                💾 儲存到檔案
              </button>
              <button type="button" onClick={handleResetSelector} style={miniBtnStyle}>
                ↩️ 還原
              </button>
              <button type="button" onClick={handleCopyCss} style={miniBtnStyle}>
                📋 複製
              </button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '4px 7px',
  borderRadius: 6,
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(0,0,0,0.35)',
  color: '#f8fafc',
  fontSize: 12,
  fontFamily: 'monospace',
  boxSizing: 'border-box',
};

const miniBtnStyle: React.CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.08)',
  color: '#f8fafc',
  fontSize: 11.5,
  cursor: 'pointer',
};

const scopeBtnStyle: React.CSSProperties = {
  flex: 1,
  padding: '5px 8px',
  borderRadius: 6,
  border: 'none',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 600,
  cursor: 'pointer',
};
