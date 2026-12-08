import { FiCalendar, FiLayers, FiLock, FiUnlock } from "react-icons/fi";

const FinancialYearStats = ({
  financialYear,
  totalForms,
  restrictedFields,
  unrestrictedFields,
}) => {
  const stats = [
    {
      label: "Selected Financial Year",
      value: `${financialYear}-${financialYear + 1}`,
      icon: FiCalendar,
      iconStyle: "bg-blue-50 text-blue-700",
    },
    {
      label: "Total Modules",
      value: totalForms,
      icon: FiLayers,
      iconStyle: "bg-slate-100 text-slate-700",
    },
    {
      label: "Restricted Fields",
      value: restrictedFields,
      icon: FiLock,
      iconStyle: "bg-amber-50 text-amber-700",
    },
    {
      label: "Unrestricted Fields",
      value: unrestrictedFields,
      icon: FiUnlock,
      iconStyle: "bg-green-50 text-green-700",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {stats.map((item) => {
        const Icon = item.icon;

        return (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-4">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center ${item.iconStyle}`}>
                <Icon size={22} />
              </div>

              <div>
                <p className="text-sm text-slate-500">{item.label}</p>

                <h3 className="text-xl font-semibold text-[#0f2744] mt-1">
                  {item.value}
                </h3>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default FinancialYearStats;
