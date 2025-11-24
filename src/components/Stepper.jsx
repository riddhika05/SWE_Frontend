import React from 'react';

const Stepper = ({ currentStep }) => {
  const steps = [
    { icon: null, label: 'CFG/Input Analysis (F1)', index: 0 },
    { icon: null, label: 'GA Test Generation (F2)', index: 1 },
    { icon: null, label: 'Mock Execution & Fit. (F3)', index: 2 },
    { icon: null, label: 'Tarantula Scores (F5)', index: 3 },
    { icon: null, label: 'Final Report (F6)', index: 4 },
  ];

  return (
    <div className="flex justify-between items-start text-xs sm-text-sm p-4 bg-slate-700 rounded-xl shadow-inner mb-6">
      {steps.map((step, index) => (
        <div key={index} className={`flex flex-col items-center transition-all duration-300 w-1/5 ${currentStep >= step.index ? 'text-green-400' : 'text-gray-500'}`}>
          <div className={`p-3 rounded-full mb-1 sm-mb-2 ${currentStep >= step.index ? 'bg-green-900 ring-2 ring-green-600' : 'bg-slate-600'}`}>
            <div className="w-5 h-5" />
          </div>
          <span className="text-center font-medium hidden sm-block">{step.label}</span>
        </div>
      ))}
    </div>
  );
};

export default Stepper;
