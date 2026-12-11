import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/**
 * Shared back-to-dashboard button used across all test suite headers.
 * Navigates to '/' on click. Fully self-contained — no props required.
 */
export default function BackButton() {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate('/')}
      onMouseEnter={e => {
        e.currentTarget.style.background = 'var(--fq-raised)';
        e.currentTarget.style.color = 'var(--fq-text)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'var(--fq-raised)';
        e.currentTarget.style.color = 'var(--fq-soft)';
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 18px',
        background: 'var(--fq-raised)',
        border: '1px solid var(--fq-line)',
        borderRadius: 6,
        color: 'var(--fq-soft)',
        cursor: 'pointer',
        fontSize: 15,
        fontWeight: 500,
        transition: 'background 0.15s, color 0.15s',
        flexShrink: 0,
      }}
      title="Back to Dashboard"
    >
      <ArrowLeft size={16} />
      Back
    </button>
  );
}
