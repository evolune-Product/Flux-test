import { Handle, Position } from '@xyflow/react';

const METHOD_COLORS = {
  GET: 'bg-fq-pass',
  POST: 'bg-fq-action',
  PUT: 'bg-fq-warn',
  PATCH: 'bg-fq-warn',
  DELETE: 'bg-fq-fail',
};

function RequestNode({ data, selected }) {
  const methodColor = METHOD_COLORS[data.method] || 'bg-fq-selected';
  const extractionCount = Array.isArray(data.extractions) ? data.extractions.length : 0;

  let ringClass = '';
  let overlayContent = null;

  if (data._result === 'RUNNING') {
    ringClass = ' ring-2 ring-fq-focus animate-pulse';
  } else if (data._result === 'PASS') {
    ringClass = ' ring-2 ring-fq-pass';
    overlayContent = (
      <div className="absolute -top-2 -right-2 w-5 h-5 bg-fq-pass rounded-full flex items-center justify-center shadow-lg">
        <svg className="w-3 h-3 text-fq-text" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>
    );
  } else if (data._result === 'FAIL') {
    ringClass = ' ring-2 ring-fq-fail';
    overlayContent = (
      <div className="absolute -top-2 -right-2 w-5 h-5 bg-fq-fail rounded-full flex items-center justify-center shadow-lg">
        <svg className="w-3 h-3 text-fq-text" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`relative bg-fq-raised border rounded min-w-[200px] max-w-[240px] shadow-xl transition-all duration-300
        ${selected ? 'border-fq-focus' : 'border-fq-line-strong'}
        ${ringClass}
      `}
    >
      {/* Result badge overlay */}
      {overlayContent}

      {/* Input handle (left) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-fq-selected !border-2 !border-fq-line-strong hover:!bg-fq-action transition-colors"
      />

      {/* Header */}
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className={`text-xs font-semibold px-2 py-0.5 rounded text-fq-text ${methodColor} shrink-0`}>
          {data.method || 'GET'}
        </span>
        <span className="text-fq-text text-[13px] font-semibold truncate" title={data.label}>
          {data.label || 'Request'}
        </span>
      </div>

      {/* Endpoint */}
      <div className="px-3 pb-2">
        <code className="text-fq-soft text-xs font-mono break-all line-clamp-2" title={data.endpoint}>
          {data.endpoint || '/endpoint'}
        </code>
      </div>

      {/* Footer meta */}
      <div className="flex items-center gap-3 px-3 pb-3 border-t border-fq-line pt-2 mt-1">
        <span className="text-fq-muted text-xs">
          Status: <span className="text-fq-soft">{data.expected_status || 200}</span>
        </span>
        {extractionCount > 0 && (
          <span className="text-fq-link text-xs">
            {extractionCount} var{extractionCount !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Details tooltip when result exists */}
      {data._details && (
        <div className={`px-3 pb-2 text-xs truncate ${data._result === 'PASS' ? 'text-fq-pass' : 'text-fq-fail'}`}
          title={data._details}>
          {data._details}
        </div>
      )}

      {/* Output handle (right) */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-fq-selected !border-2 !border-fq-line-strong hover:!bg-fq-action transition-colors"
      />
    </div>
  );
}

export default RequestNode;
