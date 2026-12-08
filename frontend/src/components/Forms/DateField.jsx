// const DateField = ({
//   label,
//   name,
//   value,
//   onChange,
//   futureDate = false,
//   readonly = false,
//   min,
//   max,
//   register,
// }) => {
//   const today = new Date().toISOString().split("T")[0];

//   return (
//     <div className="flex flex-col gap-1">
//       <label className="text-sm font-medium">{label}</label>

//       <input
//         type="date"
//         name={name}
//         disabled={readonly}
//         min={min}
//         max={futureDate ? undefined : today}
//         {...(register ? register(name) : { value, onChange })}
//         className={`border border-zinc-400 rounded px-3 py-2 outline-none
//           ${
//             readonly
//               ? "bg-gray-300 cursor-not-allowed"
//               : "focus:ring-1 focus:ring-blue-500"
//           }`}
//       />
//     </div>
//   );
// };

// export default DateField;

// components/Forms/DateField.jsx
const DateField = ({
  label,
  name,
  value,
  onChange,
  futureDate = false,
  readonly = false,
  disabled = false,
  min,
  max,
  register,
  error,
  validation,
  historical = false,
}) => {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  const registration = register ? register(name, validation) : null;
  const effectiveMax = historical
    ? undefined
    : futureDate
      ? max
      : max && max < today
        ? max
        : today;

  const handleChange = (e) => {
    registration?.onChange(e);
    onChange?.(e);
  };

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        type="date"
        name={name}
        {...(registration ?? { value })}
        readOnly={readonly}
        disabled={disabled}
        min={historical ? undefined : min}
        max={effectiveMax}
        onChange={handleChange}
        aria-invalid={Boolean(error)}
        className={`border rounded px-3 py-2 outline-none ${error ? "border-red-500" : "border-zinc-400"} ${readonly || disabled ? "bg-gray-300 cursor-not-allowed" : "focus:ring-1 focus:ring-blue-500"}`}
      />
      {error && <p className="text-red-500 text-sm">{error}</p>}
    </div>
  );
};
export default DateField;
