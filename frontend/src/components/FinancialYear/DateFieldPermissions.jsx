import { useState } from "react";

import {
  FiLock,
  FiUnlock,
  FiChevronDown,
  FiChevronUp,
  FiSettings,
} from "react-icons/fi";

const DateFieldPermissions = ({
  forms,
  onToggleField,
  onUpdateAllFields,
  disabled = false,
}) => {
  const [expandedForms, setExpandedForms] = useState(() =>
    Object.fromEntries(forms.map((form) => [form.key, true])),
  );

  const toggleForm = (formKey) => {
    setExpandedForms((prev) => ({
      ...prev,
      [formKey]: !prev[formKey],
    }));
  };

  const expandAll = () => {
    setExpandedForms(Object.fromEntries(forms.map((form) => [form.key, true])));
  };

  const collapseAll = () => {
    setExpandedForms(
      Object.fromEntries(forms.map((form) => [form.key, false])),
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      {/* Header */}

      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-[#0f2744] flex items-center justify-center">
            <FiSettings size={22} />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-[#0f2744]">
              Date Field Permissions
            </h2>

            <p className="text-sm text-slate-500">
              Manage financial year restrictions for each module.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">
            Expand All
          </button>

          <button
            type="button"
            onClick={collapseAll}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">
            Collapse All
          </button>
        </div>
      </div>

      {/* Modules */}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {forms.map((form) => {
          const restrictedCount = form.fields.filter(
            (field) => field.isRestricted,
          ).length;

          const expanded = expandedForms[form.key];

          return (
            <div
              key={form.key}
              className="border border-slate-200 rounded-xl overflow-hidden">
              {/* Module Header */}

              <div className="bg-slate-50 p-4">
                <button
                  type="button"
                  onClick={() => toggleForm(form.key)}
                  className="flex justify-between items-center w-full text-left">
                  <div>
                    <h3 className="font-semibold text-[#0f2744]">
                      {form.label}
                    </h3>

                    <p className="text-xs text-slate-500 mt-1">
                      {restrictedCount} of {form.fields.length} fields
                      restricted
                    </p>
                  </div>

                  {expanded ? <FiChevronUp /> : <FiChevronDown />}
                </button>
              </div>

              {expanded && (
                <>
                  {/* Bulk Actions */}

                  <div className="flex justify-end gap-3 px-4 py-3 border-b border-slate-100">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onUpdateAllFields(form.key, true)}
                      className="text-xs font-medium text-amber-700 disabled:opacity-50">
                      Restrict All
                    </button>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onUpdateAllFields(form.key, false)}
                      className="text-xs font-medium text-green-700 disabled:opacity-50">
                      Allow All Dates
                    </button>
                  </div>

                  {/* Date Fields */}

                  {form.fields.map((field) => (
                    <div
                      key={field.key}
                      className="flex justify-between items-center gap-4 p-4 border-b border-slate-100 last:border-b-0">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                            field.isRestricted
                              ? "bg-amber-50 text-amber-700"
                              : "bg-green-50 text-green-700"
                          }`}>
                          {field.isRestricted ? (
                            <FiLock size={18} />
                          ) : (
                            <FiUnlock size={18} />
                          )}
                        </div>

                        <div>
                          <p className="font-medium text-slate-700">
                            {field.label}
                          </p>

                          <p
                            className={`text-sm mt-1 ${
                              field.isRestricted
                                ? "text-amber-700"
                                : "text-green-700"
                            }`}>
                            {field.isRestricted
                              ? "Financial year only"
                              : "Any date allowed"}
                          </p>
                        </div>
                      </div>

                      {/* Toggle Switch */}

                      <button
                        type="button"
                        role="switch"
                        aria-checked={field.isRestricted}
                        aria-label={`Restrict ${form.label} ${field.label}`}
                        disabled={disabled}
                        onClick={() => onToggleField(form.key, field.key)}
                        className={`relative shrink-0 w-14 h-8 rounded-full transition-colors disabled:opacity-50 ${
                          field.isRestricted ? "bg-[#0f2744]" : "bg-slate-300"
                        }`}>
                        <span
                          className={`absolute top-1 left-1 w-6 h-6 bg-white rounded-full shadow transition-transform ${
                            field.isRestricted
                              ? "translate-x-6"
                              : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default DateFieldPermissions;
