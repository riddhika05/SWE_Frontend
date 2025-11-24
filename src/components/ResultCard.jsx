import React from 'react';

const ResultCard = ({ title, content, color }) => (
  <div className={`bg-slate-800 p-6 rounded-xl shadow-lg border-t-4 border-${color}-500`}>
    <h3 className={`text-xl font-bold text-${color}-400 mb-3`}>{title}</h3>
    <div className="text-slate-300 space-y-1">{content}</div>
  </div>
);

export default ResultCard;
