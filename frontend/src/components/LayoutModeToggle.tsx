import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useLayoutMode } from '../contexts/LayoutModeContext';

interface Props {
  /** `light` — horizontal pill for the complex topbar.
   *  `dark`  — vertical stack for the simple 72px sidebar (where a
   *  horizontal pill would overflow and get clipped). */
  variant?: 'light' | 'dark';
  className?: string;
}

/** Pill toggle that flips between Simple (Dashboard) and Complex (Pro) layouts.
 *  Persists the choice to localStorage and navigates to the canonical entry
 *  point for the chosen mode. */
const LayoutModeToggle: React.FC<Props> = ({ variant = 'light', className = '' }) => {
  const { mode, setMode } = useLayoutMode();
  const navigate = useNavigate();

  const switchTo = (next: 'simple' | 'complex') => {
    if (next === mode) return;
    setMode(next);
    navigate(next === 'simple' ? '/today' : '/action-center');
  };

  const isDark = variant === 'dark';

  if (isDark) {
    // 72px sidebar: stack vertically so both options stay readable.
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          background: 'rgba(255,255,255,0.06)',
          borderRadius: 9,
          padding: 3,
          width: 56,
        }}
        role="group"
        aria-label="Layout mode"
      >
        <button
          type="button"
          onClick={() => switchTo('simple')}
          aria-pressed={mode === 'simple'}
          style={{
            ...darkBtnBase,
            ...(mode === 'simple'
              ? { background: '#fff', color: '#111' }
              : { color: 'rgba(255,255,255,0.55)' }),
          }}
        >
          Dash
        </button>
        <button
          type="button"
          onClick={() => switchTo('complex')}
          aria-pressed={mode === 'complex'}
          style={{
            ...darkBtnBase,
            ...(mode === 'complex'
              ? { background: '#fff', color: '#111' }
              : { color: 'rgba(255,255,255,0.55)' }),
          }}
        >
          Pro
        </button>
      </div>
    );
  }

  // Light variant: horizontal pill for the complex topbar.
  return (
    <div
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        background: '#EFEFED',
        borderRadius: 9,
        padding: 3,
      }}
      role="group"
      aria-label="Layout mode"
    >
      <button
        type="button"
        onClick={() => switchTo('simple')}
        aria-pressed={mode === 'simple'}
        style={{
          ...lightBtnBase,
          ...(mode === 'simple' ? { background: '#111', color: '#fff' } : { color: '#888' }),
        }}
      >
        Dashboard
      </button>
      <button
        type="button"
        onClick={() => switchTo('complex')}
        aria-pressed={mode === 'complex'}
        style={{
          ...lightBtnBase,
          ...(mode === 'complex' ? { background: '#111', color: '#fff' } : { color: '#888' }),
        }}
      >
        Pro
      </button>
    </div>
  );
};

const lightBtnBase: React.CSSProperties = {
  fontSize: 11.5,
  fontWeight: 600,
  padding: '5px 11px',
  borderRadius: 7,
  border: 'none',
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: 'background 0.13s, color 0.13s',
  background: 'transparent',
  lineHeight: 1,
  whiteSpace: 'nowrap',
};

const darkBtnBase: React.CSSProperties = {
  fontSize: 9.5,
  fontWeight: 700,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  padding: '5px 0',
  width: '100%',
  borderRadius: 7,
  border: 'none',
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: 'background 0.13s, color 0.13s',
  background: 'transparent',
  lineHeight: 1,
  whiteSpace: 'nowrap',
};

export default LayoutModeToggle;
