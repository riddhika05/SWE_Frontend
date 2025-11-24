import React from 'react';

const CodeViewer = ({ title, content }) => (
  <div className="bg-slate-900 rounded-lg p-4 shadow-inner h-96 overflow-auto border border-slate-700">
    <h3 className="text-lg font-semibold text-blue-400 mb-3 border-b border-slate-700 pb-2">{title}</h3>
    <pre className="text-sm text-green-400 font-mono whitespace-pre-wrap">{typeof content === 'string' ? content : JSON.stringify(content, null, 2)}</pre>
  </div>
);

export default CodeViewer;
