import React from 'react';
import { formatCurrency } from '../../../utils/formatters';
import { Driver, SalaryStructure } from '../../../types';
import { Users, AlertTriangle, ArrowRight, ShieldAlert, CheckCircle2 } from 'lucide-react';

interface MissingStructureAlertModalProps {
  unassignedDrivers: Driver[];
  salaryStructures: SalaryStructure[];
  onNavigateToSalaryStructures?: () => void;
}

export const MissingStructureAlertModalContent: React.FC<MissingStructureAlertModalProps> = ({
  unassignedDrivers,
  salaryStructures,
  onNavigateToSalaryStructures,
}) => {
  return (
    <div className="space-y-4 text-xs">
      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-amber-900">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h4 className="font-bold text-sm text-amber-900">
            {unassignedDrivers.length} Drivers Without Active Salary Structure
          </h4>
          <p className="text-[11px] text-amber-800 mt-1">
            According to the Trip Sheet payroll policy, only drivers with an active salary structure assignment can be enrolled into monthly payroll runs.
            Drivers listed below will be excluded from the payroll cycle until assigned.
          </p>
        </div>
      </div>

      <div className="border border-gray-200 rounded-xl overflow-hidden bg-white max-h-96 overflow-y-auto">
        <div className="p-2.5 bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-500 uppercase flex justify-between">
          <span>Driver Name / Pilot #</span>
          <span>Contact & Status</span>
        </div>
        <div className="divide-y divide-gray-100">
          {unassignedDrivers.map(d => (
            <div key={d.id} className="p-2.5 flex items-center justify-between hover:bg-gray-50/60">
              <div>
                <span className="font-semibold text-gray-900 block">{d.fullName}</span>
                <span className="font-mono text-[10px] text-emerald-800 font-bold">{d.driverNumber}</span>
              </div>
              <div className="text-right">
                <span className="text-gray-600 block">{d.phone || 'No phone'}</span>
                <span className="text-[10px] text-amber-700 font-medium">Assignment Required</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-between">
        <span className="text-gray-600">
          Available Structures: <strong className="text-gray-900">{salaryStructures.length} active templates</strong>
        </span>
        {onNavigateToSalaryStructures && (
          <button
            type="button"
            onClick={onNavigateToSalaryStructures}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
          >
            Go to Salary Structures <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
