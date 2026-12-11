import React, { useEffect } from 'react';
import { CheckCircle, XCircle, AlertCircle, X } from 'lucide-react';

const Toast = ({ message, type = 'success', onClose, duration = 3000 }) => {
  useEffect(() => {
    if (duration) {
      const timer = setTimeout(() => {
        onClose();
      }, duration);

      return () => clearTimeout(timer);
    }
  }, [duration, onClose]);

  const icons = {
    success: <CheckCircle size={24} className="text-fq-pass" />,
    error: <XCircle size={24} className="text-fq-fail" />,
    warning: <AlertCircle size={24} className="text-fq-warn" />,
    info: <AlertCircle size={24} className="text-fq-link" />
  };

  const bgColors = {
    success: 'bg-fq-pass border-fq-pass',
    error: 'bg-fq-fail border-fq-fail-line',
    warning: 'bg-fq-warn border-fq-warn',
    info: 'bg-fq-action border-fq-focus'
  };

  const textColors = {
    success: 'text-fq-pass',
    error: 'text-fq-fail',
    warning: 'text-fq-warn',
    info: 'text-fq-link'
  };

  return (
    <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[100] animate-slideDown">
      <div className={`${bgColors[type]} border-2 rounded shadow-2xl p-4 pr-12 flex items-center gap-3 min-w-[400px] max-w-[600px]`}>
        {icons[type]}
        <div className="flex-1">
          <p className={`${textColors[type]} font-semibold text-[13px]`}>{message}</p>
        </div>
        <button
          onClick={onClose}
          className={`absolute top-3 right-3 ${textColors[type]} hover:opacity-70 transition-opacity`}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
};

export default Toast;
