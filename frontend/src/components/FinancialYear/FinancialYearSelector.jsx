import { FiCalendar, FiChevronDown } from "react-icons/fi";

const FinancialYearSelector = ({
  financialYear,
  financialYears,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-11 h-11 rounded-lg bg-slate-100 text-[#0f2744] flex items-center justify-center">
          <FiCalendar size={22} />
        </div>

        <div>
          <h2 className="text-lg font-semibold text-[#0f2744]">
            Financial Year Selection
          </h2>

          <p className="text-sm text-slate-500">
            Select the permitted financial year.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Financial Year Dropdown */}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Financial Year
          </label>

          <div className="relative">
            <select
              value={financialYear}
              disabled={disabled}
              onChange={(e) => onChange(Number(e.target.value))}
              className="w-full appearance-none border border-slate-300 rounded-lg px-4 py-3 outline-none focus:border-[#0f2744] bg-white disabled:opacity-50">
              {financialYears.map((year) => (
                <option key={year} value={year}>
                  {year}-{year + 1}
                </option>
              ))}
            </select>

            <FiChevronDown className="absolute right-4 top-4 text-slate-500 pointer-events-none" />
          </div>
        </div>

        {/* Start Date */}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Start Date
          </label>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-slate-700">
            01 April {financialYear}
          </div>
        </div>

        {/* End Date */}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            End Date
          </label>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-slate-700">
            31 March {financialYear + 1}
          </div>
        </div>
      </div>
    </div>
  );
};

export default FinancialYearSelector;
