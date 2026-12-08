export const financialYearFields = [
    {
        key: "Challan",
        label: "Council Challan",
        fields: [
            {
                key: "counterfoilDate",
                label: "Counterfoil Date",
                isRestricted: true,
            },
            {
                key: "challanDate",
                label: "Challan Date",
                isRestricted: true,
            },
            {
                key: "treasuryChallanDate",
                label: "Treasury Challan Date",
                isRestricted: true,
            },
        ],
    },

    {
        key: "StateChallan",
        label: "State Challan",
        fields: [
            {
                key: "challanDate",
                label: "Challan Date",
                isRestricted: true,
            },
            {
                key: "sanctionLetterDate",
                label: "Sanction Letter Date",
                isRestricted: false,
            },
            {
                key: "treasuryChallanDate",
                label: "Treasury Challan Date",
                isRestricted: true,
            },
        ],
    },

    {
        key: "CashReceipt",
        label: "Cash Receipt",
        fields: [
            {
                key: "date",
                label: "Receipt Date",
                isRestricted: true,
            },
            {
                key: "letterDate",
                label: "Letter Date",
                isRestricted: false,
            },
        ],
    },

    {
        key: "Expenditure",
        label: "Expenditure",
        fields: [
            {
                key: "voucherDate",
                label: "Voucher Date",
                isRestricted: true,
            },
            {
                key: "requisitionDate",
                label: "Requisition Date",
                isRestricted: false,
            },
            {
                key: "chequeIssueDate",
                label: "Cheque Issue Date",
                isRestricted: true,
            },
            {
                key: "treasuryDate",
                label: "Treasury Date",
                isRestricted: true,
            },
        ],
    },

    {
        key: "challanTwo",
        label: "Challan Two",
        fields: [
            {
                key: "kaacChallanDate",
                label: "KAAC Challan Date",
                isRestricted: true,
            },
            {
                key: "treasuryChallanDate",
                label: "Treasury Challan Date",
                isRestricted: true,
            },
        ],
    },
];