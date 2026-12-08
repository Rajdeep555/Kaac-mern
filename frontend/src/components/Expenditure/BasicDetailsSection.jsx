import InputField from "../Forms/InputField";
import SelectField from "../Forms/SelectField";
import DateField from "../Forms/DateField";

const months = [
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
  "January",
  "February",
  "March",
];
const BasicDetailsSection = ({
  register,
  control,
  departments = [],
  ddos = [],
  grants = [],
  isEditMode,
  fyAccess,
}) => {
  const {
    fy,
    month,
    years,
    restricted,
    blocked,
    config,
    dateProps,
    changeYear,
    changeMonth,
  } = fyAccess;
  return (
    <>
      <div className="col-span-full rounded border border-blue-200 bg-blue-50 p-3 text-sm">
        {config
          ? `Active Financial Year: ${config.financialYear} (${config.startDate} to ${config.endDate})`
          : "Financial year configuration unavailable"}
        {blocked && <p>Submission is temporarily blocked.</p>}
      </div>
      <SelectField
        label="Select Sector"
        name="sector"
        control={control}
        options={[
          { label: "Select Sector", value: "" },
          { label: "01-COUNCIL", value: "COUNCIL" },
          { label: "02-STATE", value: "STATE" },
        ]}
      />
      {isEditMode ? (
        <InputField
          label="Voucher No"
          name="voucherNo"
          register={register}
          readonly
          helperText="( System assigned )"
        />
      ) : (
        <div>
          <label className="block text-sm font-medium">Voucher No</label>
          <input
            className="w-full border rounded px-3 py-2 bg-gray-100"
            value="Will be assigned on submit"
            readOnly
          />
        </div>
      )}
      <div>
        <label className="block text-sm font-medium">Financial Year</label>
        <select
          className="w-full border rounded px-3 py-2"
          value={fy}
          disabled={blocked || (restricted && !isEditMode)}
          onChange={(e) => changeYear(e.target.value)}>
          <option value="">Select Financial Year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <input type="hidden" {...register("financialYear")} />
      </div>
      <div>
        <label className="block text-sm font-medium">Month</label>
        <select
          className="w-full border rounded px-3 py-2"
          value={month}
          disabled={blocked || !fy}
          onChange={(e) => changeMonth(e.target.value)}>
          <option value="">Select Month</option>
          {months.map((m, i) => (
            <option key={m} value={String(((i + 3) % 12) + 1).padStart(2, "0")}>
              {m}
            </option>
          ))}
        </select>
        <input type="hidden" {...register("month")} />
      </div>
      <DateField
        label="Date"
        name="voucherDate"
        register={register}
        {...dateProps("voucherDate")}
      />
      <InputField
        label="Requisition No"
        name="requisitionNo"
        register={register}
      />
      <DateField
        label="Requisition Date"
        name="requisitionDate"
        register={register}
        {...dateProps("requisitionDate")}
      />
      <SelectField
        label="Grant Name & No"
        name="grantNo"
        control={control}
        options={[{ label: "Select Grant", value: "" }, ...grants]}
      />
      <SelectField
        label="Department Name & Code"
        name="department"
        control={control}
        options={[{ label: "Select Department", value: "" }, ...departments]}
      />
      <SelectField
        label="Select DDO"
        name="ddo"
        control={control}
        options={[{ label: "Select DDO", value: "" }, ...ddos]}
      />
    </>
  );
};
export default BasicDetailsSection;
