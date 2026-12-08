import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";
import logger from "../../utils/logger.js";

// ─────────────────────────────────────────────────────────────
// STATEMENT 1 - Summary of Transactions
// Two columns: previous period + current period (based on from/to)
//
// SECTOR RULES
// ------------
// Every getter below takes `sector` = "STATE" | "COUNCIL" | undefined/null/"CONSOLIDATED".
// - "STATE"   → state-specific rules (kept as-is from the previous version
//               unless explicitly called out below).
// - "COUNCIL" → council-specific rules (new, per spec).
// - anything else (no sector / "CONSOLIDATED") → CONSOLIDATED, computed as
//   STATE-result + COUNCIL-result for that same function/date range. This
//   guarantees the consolidated statement is always the true sum of the two
//   sectors, now that their underlying rules diverge on several lines.
//
// Date column per table (confirmed against schema):
//   challan          → challanDate
//   cashReceipt      → date
//   expenditure      → voucherDate
//   challanTwo       → kaacChallanDate
//   challanFromBill  → voucharDate   (NOT voucherDate — no 'e')
//   stateChallan     → challanDate
// ─────────────────────────────────────────────────────────────

// Builds a Prisma-style { gte, lte } range from raw from/to date strings
const getDateRangeFromParams = (from, to) => {
    if (!from && !to) return null;
    const range = {};
    if (from) range.gte = new Date(`${from}T00:00:00.000Z`);
    if (to) range.lte = new Date(`${to}T23:59:59.999Z`);
    return range;
};

// Builds a Prisma-style { lte } range only — no lower bound — so it
// captures every record on file up to and including the given date.
// Used to compute TRUE (cumulative) cash balances as of a date, as
// opposed to getDateRangeFromParams' windowed from/to range which only
// captures movement inside a single financial year.
const getUptoDateRange = (dateStr) => {
    if (!dateStr) return null;
    return { lte: new Date(`${dateStr}T23:59:59.999Z`) };
};

const safeNum = (val) => Number(val ?? 0);

// Shifts a "YYYY-MM-DD" string by `delta` whole years (e.g. -1 for the
// previous financial year), keeping month/day fixed. Used to build the
// "previous period" column from the same from/to filter the user picked.
const shiftYear = (dateStr, delta) => {
    if (!dateStr) return null;
    const d = new Date(`${dateStr}T00:00:00.000Z`);
    d.setUTCFullYear(d.getUTCFullYear() + delta);
    return d.toISOString().slice(0, 10);
};

// Major/minor head values are stored as strings across these tables.
// These helpers keep the parseInt-and-compare style already used in the file.
const parseHead = (v) => parseInt(v, 10);
const headEquals = (v, target) => parseHead(v) === target;
const headInRange = (v, min, max) => {
    const n = parseHead(v);
    return !Number.isNaN(n) && n >= min && n <= max;
};
const headExcluded = (v, list) => list.includes(parseHead(v));

// The one challan currently used to bootstrap the receipt-side Treasury
// Balance (see getTreasuryBalanceReceiptBootstrap below) — declared here
// so it can also be excluded from Total Revenue Receipts (COUNCIL) to
// avoid double-counting it.
const TREASURY_BALANCE_BOOTSTRAP_CHALLAN_NO = "KAAC-27-1615";

// ─────────────────────────────────────────────────────────────
// amountType values used in `challanFromBill`, mapped from the
// corresponding Expenditure deduction field name. Used to build the
// council-side amountType filter lists below.
// ─────────────────────────────────────────────────────────────
const AMOUNT_TYPE = {
    earnestMoneyDeduction: "Earnest Money",
    ptax: "Professional Tax",
    carLoanRecovery: "Car Loan",
    houseLoanRecovery: "Building Loan",
    houseRent: "House Rent",
    securityDepositsDeduction: "Security Deposits",
    monopoly: "Monopoly",
    forestRoyalty: "Forest Royalty",
    mcForestRoyalty: "MC Forest Royalty",
    advanceRecovery: "Advance Payment",
    otherDeductions: "Other Deductions",
    cgst: "CGST",
    sgst: "SGST",
    igst: "IGST",
    itax: "ITAX",
    mdrrf: "MDRRF",
    dmft: "DMFT",
    labourCess: "Labour Cess",
    itForestRoyalty: "IT Forest Royalty",
    vat: "VAT",
    cpfCouncil: "CPF Council Share",
    cpfContribution: "CPF Contribution",
    cpfRecovery: "CPF Advance",
};

// Council-side amountType groupings (challanFromBill.amountType)
const COUNCIL_REVENUE_RECEIPT_TYPES = [
    AMOUNT_TYPE.ptax,
    AMOUNT_TYPE.forestRoyalty,
    AMOUNT_TYPE.mcForestRoyalty,
    AMOUNT_TYPE.houseRent,
    AMOUNT_TYPE.monopoly,
];

const COUNCIL_TAXES_DEDUCTED_TYPES = [
    AMOUNT_TYPE.cgst,
    AMOUNT_TYPE.dmft,
    AMOUNT_TYPE.igst,
    AMOUNT_TYPE.itForestRoyalty,
    AMOUNT_TYPE.itax,
    AMOUNT_TYPE.labourCess,
    AMOUNT_TYPE.mdrrf,
    AMOUNT_TYPE.sgst,
    AMOUNT_TYPE.vat,
];

const COUNCIL_SECURITY_DEDUCTED_TYPES = [
    AMOUNT_TYPE.securityDepositsDeduction, // "Security Deposits"
    AMOUNT_TYPE.earnestMoneyDeduction, // "Earnest Money"
];

const COUNCIL_OTHER_RECOVERIES_TYPES = [
    AMOUNT_TYPE.cpfCouncil,
    AMOUNT_TYPE.cpfContribution,
    AMOUNT_TYPE.cpfRecovery,
    AMOUNT_TYPE.otherDeductions,
];

const COUNCIL_OTHER_DEPOSITS_TYPES = [
    AMOUNT_TYPE.cpfCouncil,
    AMOUNT_TYPE.cpfContribution,
    AMOUNT_TYPE.cpfRecovery,
];

// majorHeads excluded from Council "Total Revenue Receipts" challan pull
const COUNCIL_REVENUE_RECEIPT_EXCLUDED_HEADS = [661, 662, 663, 664, 8443];

// ─────────────────────────────────────────────────────────────
// RECEIPT SIDE FUNCTIONS
// ─────────────────────────────────────────────────────────────

// 1. Total Revenue Receipts
//
// STATE:
//   challan (challanType STATE)
//   +
//   stateChallan (majorHead 2011–3999 + 8550)
//
// COUNCIL:
//   challan (challanType COUNCIL), EXCLUDING majorHead 661/662/663/664
//   +
//   challanFromBill (amountType in council revenue list, sector in [COUNCIL, STATE])

const getTotalRevenueReceipts = async (sector, dateRange) => {
    // =========================
    // STATE
    // =========================
    if (sector === "STATE") {
        const [challans, stateChallanRows] = await Promise.all([
            prisma.challan.findMany({
                where: {
                    isActive: true,
                    challanType: "STATE",
                    ...(dateRange ? { challanDate: dateRange } : {}),
                },
                select: {
                    amount: true,
                },
            }),

            prisma.stateChallan.findMany({
                where: {
                    sector: "STATE",
                    ...(dateRange ? { challanDate: dateRange } : {}),
                },
                select: {
                    totalAmount: true,
                    majorHead: true,
                },
            }),
        ]);

        const challanTotal = challans.reduce(
            (s, r) => s + safeNum(r.amount),
            0
        );

        const stateChallanTotal = stateChallanRows.reduce((s, r) => {
            // Include:
            // 2011–3999
            // OR
            // 8550
            const isIncluded =
                headInRange(r.majorHead, 2011, 3999) ||
                String(r.majorHead) === "8550";

            if (!isIncluded) {
                return s;
            }

            return s + safeNum(r.totalAmount);
        }, 0);

        return challanTotal + stateChallanTotal;
    }

    // =========================
    // COUNCIL
    // =========================
    if (sector === "COUNCIL") {
        const [challans, cfbRows] = await Promise.all([
            prisma.challan.findMany({
                where: {
                    isActive: true,
                    challanType: "COUNCIL",

                    majorHead: { not: '8443' },
                    ...(dateRange ? { challanDate: dateRange } : {}),
                },
                select: {
                    amount: true,
                    majorHead: true,
                },
            }),

            prisma.challanFromBill.findMany({
                where: {
                    isActive: true,
                    amountType: {
                        in: COUNCIL_REVENUE_RECEIPT_TYPES,
                    },
                    sector: {
                        in: ["COUNCIL", "STATE"],
                    },
                    ...(dateRange ? { voucharDate: dateRange } : {}),
                },
                select: {
                    amount: true,
                },
            }),
        ]);

        const challanTotal = challans
            .filter(
                (r) =>
                    !headExcluded(
                        r.majorHead,
                        COUNCIL_REVENUE_RECEIPT_EXCLUDED_HEADS
                    )
            )
            .reduce((s, r) => s + safeNum(r.amount), 0);

        const cfbTotal = cfbRows.reduce(
            (s, r) => s + safeNum(r.amount),
            0
        );

        return challanTotal + cfbTotal;
    }

    // =========================
    // CONSOLIDATED
    // =========================
    const [stateTotal, councilTotal] = await Promise.all([
        getTotalRevenueReceipts("STATE", dateRange),
        getTotalRevenueReceipts("COUNCIL", dateRange),
    ]);

    return stateTotal + councilTotal;
};


// 2. Total Expenditure on Revenue Account
//
// STATE:
//   Expenditure, majorHead 2011–3999 + 8550, sector STATE
//
// COUNCIL:
//   Expenditure, majorHead 201–224, sector COUNCIL

const getTotalRevenueExpenditure = async (sector, dateRange) => {
    // =========================
    // STATE
    // =========================
    if (sector === "STATE") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: {
                grossAmount: true,
                majorHead: true,
            },
        });

        rows = rows.filter(
            (r) =>
                headInRange(r.majorHead, 2011, 3999) ||
                String(r.majorHead) === "8550"
        );

        return rows.reduce(
            (s, r) => s + safeNum(r.grossAmount),
            0
        );
    }

    // =========================
    // COUNCIL
    // =========================
    if (sector === "COUNCIL") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: {
                grossAmount: true,
                majorHead: true,
            },
        });

        rows = rows.filter(
            (r) => headInRange(r.majorHead, 201, 224)
        );

        return rows.reduce(
            (s, r) => s + safeNum(r.grossAmount),
            0
        );
    }

    // =========================
    // CONSOLIDATED
    // =========================
    const [stateTotal, councilTotal] = await Promise.all([
        getTotalRevenueExpenditure("STATE", dateRange),
        getTotalRevenueExpenditure("COUNCIL", dateRange),
    ]);

    return stateTotal + councilTotal;
};

// 3. Total Capital Receipts
// STATE:   state_challans, majorHead 4000–5999, sector STATE (unchanged)
// COUNCIL: nil
const getTotalCapitalReceipts = async (sector, dateRange) => {
    if (sector === "COUNCIL") return 0;

    if (sector === "STATE") {
        const rows = await prisma.$queryRaw`
            SELECT "totalAmount"
            FROM "state_challans"
            WHERE "isActive" = true
              AND CAST("majorHead" AS INTEGER) BETWEEN 4000 AND 5999
              AND "sector" = 'STATE'::"Sector"

              ${dateRange
                ? Prisma.sql`
                    AND "challanDate" >= ${dateRange.gte}
                    AND "challanDate" <= ${dateRange.lte}
                  `
                : Prisma.empty}
        `;

        return rows.reduce((s, r) => s + safeNum(r.totalAmount), 0);
    }

    // CONSOLIDATED
    const [stateTotal, councilTotal] = await Promise.all([
        getTotalCapitalReceipts("STATE", dateRange),
        getTotalCapitalReceipts("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 4. Total Expenditure on Capital Account
// STATE:   Expenditure, majorHead 4001–5999, sector STATE (unchanged)
// COUNCIL: Expenditure, majorHead 440–443, sector COUNCIL
const getTotalCapitalExpenditure = async (sector, dateRange) => {
    if (sector === "STATE") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { grossAmount: true, majorHead: true },
        });

        rows = rows.filter((r) => headInRange(r.majorHead, 4001, 5999));

        return rows.reduce((s, r) => s + safeNum(r.grossAmount), 0);
    }

    if (sector === "COUNCIL") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { grossAmount: true, majorHead: true },
        });

        rows = rows.filter((r) => headInRange(r.majorHead, 440, 443));

        return rows.reduce((s, r) => s + safeNum(r.grossAmount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getTotalCapitalExpenditure("STATE", dateRange),
        getTotalCapitalExpenditure("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 5. Loan Received from State Govt
// STATE:   challanTwo.loansReceivedGovt, sector STATE (unchanged)
// COUNCIL: nil
const getLoanFromStateGovt = async (sector, dateRange) => {
    if (sector === "COUNCIL") return 0;

    if (sector === "STATE") {
        const rows = await prisma.challanTwo.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { kaacChallanDate: dateRange } : {}),
            },
            select: { loansReceivedGovt: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.loansReceivedGovt), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getLoanFromStateGovt("STATE", dateRange),
        getLoanFromStateGovt("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 6. Loan Received from Other Sources
// STATE:   challanTwo.loansReceivedOther, sector STATE (unchanged)
// COUNCIL: nil
const getLoanFromOtherSources = async (sector, dateRange) => {
    if (sector === "COUNCIL") return 0;

    if (sector === "STATE") {
        const rows = await prisma.challanTwo.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { kaacChallanDate: dateRange } : {}),
            },
            select: { loansReceivedOther: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.loansReceivedOther), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getLoanFromOtherSources("STATE", dateRange),
        getLoanFromOtherSources("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 7. Recoveries of Loans
// STATE:   Expenditure.carLoanRecovery + houseLoanRecovery, sector STATE (unchanged)
// COUNCIL: challan (majorHead 661) + challanFromBill (majorHead 661), sector COUNCIL
const getRecoveriesOfLoans = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { carLoanRecovery: true, houseLoanRecovery: true },
        });

        return rows.reduce(
            (s, r) => s + safeNum(r.carLoanRecovery) + safeNum(r.houseLoanRecovery),
            0
        );
    }

    if (sector === "COUNCIL") {
        const [challanRows, cfbRows] = await Promise.all([
            prisma.challan.findMany({
                where: {
                    isActive: true,
                    challanType: "COUNCIL",
                    ...(dateRange ? { challanDate: dateRange } : {}),
                },
                select: { amount: true, majorHead: true },
            }),
            prisma.challanFromBill.findMany({
                where: {
                    isActive: true,
                    sector: "COUNCIL",
                    ...(dateRange ? { voucharDate: dateRange } : {}),
                },
                select: { amount: true, majorHead: true },
            }),
        ]);

        const challanTotal = challanRows
            .filter((r) => headEquals(r.majorHead, 661))
            .reduce((s, r) => s + safeNum(r.amount), 0);

        const cfbTotal = cfbRows
            .filter((r) => headEquals(r.majorHead, 661))
            .reduce((s, r) => s + safeNum(r.amount), 0);

        return challanTotal + cfbTotal;
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getRecoveriesOfLoans("STATE", dateRange),
        getRecoveriesOfLoans("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 8. Recoveries of Advances (NEW — previously hard-coded to 0 for everyone)
// STATE:   nil (unchanged behaviour)
// COUNCIL: challanFromBill, amountType "Advance Payment", sector COUNCIL
const getRecoveriesOfAdvances = async (sector, dateRange) => {
    if (sector === "STATE") return 0;

    if (sector === "COUNCIL") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                amountType: AMOUNT_TYPE.advanceRecovery,
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getRecoveriesOfAdvances("STATE", dateRange),
        getRecoveriesOfAdvances("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// ─────────────────────────────────────────────────────────────
// DISBURSEMENT SIDE FUNCTIONS
// ─────────────────────────────────────────────────────────────

// 11. Repayment of Loan from State Govt
// STATE:   Expenditure.loanRepayGovt, sector STATE (unchanged)
// COUNCIL: nil
const getLoanRepayGovt = async (sector, dateRange) => {
    if (sector === "COUNCIL") return 0;

    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { loanRepayGovt: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.loanRepayGovt), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getLoanRepayGovt("STATE", dateRange),
        getLoanRepayGovt("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 12. Repayment of Loan from Other Sources
// STATE:   Expenditure.loanRepayOther, sector STATE (unchanged)
// COUNCIL: nil
const getLoanRepayOther = async (sector, dateRange) => {
    if (sector === "COUNCIL") return 0;

    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { loanRepayOther: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.loanRepayOther), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getLoanRepayOther("STATE", dateRange),
        getLoanRepayOther("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 13. Disbursement of Loans
// STATE:   Expenditure.loansAdvances, sector STATE (unchanged)
// COUNCIL: Expenditure, majorHead 661, sector COUNCIL — sum grossAmount
const getDisbursementOfLoans = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { loansAdvances: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.loansAdvances), 0);
    }

    if (sector === "COUNCIL") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { grossAmount: true, majorHead: true },
        });

        rows = rows.filter((r) => headEquals(r.majorHead, 661));

        return rows.reduce((s, r) => s + safeNum(r.grossAmount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getDisbursementOfLoans("STATE", dateRange),
        getDisbursementOfLoans("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 16. Disbursement of Advances (NEW — previously hard-coded to 0 for everyone)
// STATE:   nil (unchanged behaviour)
// COUNCIL: Expenditure, majorHead 8443, sector COUNCIL — sum grossAmount
const getDisbursementOfAdvances = async (sector, dateRange) => {
    if (sector === "STATE") return 0;

    if (sector === "COUNCIL") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { grossAmount: true, majorHead: true },
        });

        rows = rows.filter((r) => headEquals(r.majorHead, 8443));

        return rows.reduce((s, r) => s + safeNum(r.grossAmount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getDisbursementOfAdvances("STATE", dateRange),
        getDisbursementOfAdvances("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// ─────────────────────────────────────────────────────────────
// PART-II DEPOSIT FUND FUNCTIONS
// ─────────────────────────────────────────────────────────────

// 19 (receipt) / 18 (disbursement, same value): Taxes Deducted at Source
// STATE:   Expenditure fields (cgst, sgst, igst, itax, forestRoyalty, houseRent,
//          mcForestRoyalty, monopoly, ptax, itForestRoyalty, vat), sector STATE (unchanged)
// COUNCIL: challanFromBill, amountType in [CGST, DMFT, IGST, IT Forest Royalty,
//          ITAX, Labour Cess, MDRRF, SGST, VAT], sector COUNCIL
const getTaxesDeducted = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: {
                cgst: true, sgst: true, igst: true,
                itax: true, forestRoyalty: true, houseRent: true, mcForestRoyalty: true,
                monopoly: true, ptax: true, itForestRoyalty: true, vat: true,
            },
        });

        return rows.reduce(
            (s, r) =>
                s +
                safeNum(r.cgst) + safeNum(r.sgst) + safeNum(r.igst) +
                safeNum(r.itax) + safeNum(r.forestRoyalty) + safeNum(r.houseRent) +
                safeNum(r.mcForestRoyalty) + safeNum(r.monopoly) + safeNum(r.ptax) +
                safeNum(r.itForestRoyalty) + safeNum(r.vat),
            0
        );
    }

    if (sector === "COUNCIL") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                amountType: { in: COUNCIL_TAXES_DEDUCTED_TYPES },
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    // =========================
    // CONSOLIDATED
    // =========================
    // NOT a STATE+COUNCIL sum here. CONSOLIDATED shows only
    // challanFromBill rows matching COUNCIL_TAXES_DEDUCTED_TYPES, with
    // no sector filter at all (so it isn't limited to sector "COUNCIL").
    const consolidatedRows = await prisma.challanFromBill.findMany({
        where: {
            isActive: true,
            amountType: { in: COUNCIL_TAXES_DEDUCTED_TYPES },
            ...(dateRange ? { voucharDate: dateRange } : {}),
        },
        select: { amount: true },
    });

    return consolidatedRows.reduce((s, r) => s + safeNum(r.amount), 0);
};

// 20. Security Deposits Deducted
// STATE:   Expenditure.securityDepositsDeduction + earnestMoneyDeduction, sector STATE (unchanged)
// COUNCIL: challanFromBill, amountType in [Security Deposits, Earnest Money], sector COUNCIL
const getSecurityDepositsDeducted = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: {
                securityDepositsDeduction: true,
                earnestMoneyDeduction: true,
            },
        });

        return rows.reduce(
            (s, r) => s + safeNum(r.securityDepositsDeduction) + safeNum(r.earnestMoneyDeduction),
            0
        );
    }

    if (sector === "COUNCIL") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                amountType: { in: COUNCIL_SECURITY_DEDUCTED_TYPES },
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getSecurityDepositsDeducted("STATE", dateRange),
        getSecurityDepositsDeducted("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 21. Other Recoveries
// STATE:   challanFromBill, amountType in [Labour Cess, MDRRF, DMFT], sector STATE
// COUNCIL: challanFromBill, amountType in [CPF Council Share, CPF Contribution,
//          CPF Advance, Other Deductions], sector COUNCIL
const OTHER_RECOVERIES_STATE_TYPES = ["Labour Cess", "MDRRF", "DMFT"];

const getOtherRecoveries = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                amountType: { in: OTHER_RECOVERIES_STATE_TYPES },
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    if (sector === "COUNCIL") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                amountType: { in: COUNCIL_OTHER_RECOVERIES_TYPES },
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    // =========================
    // CONSOLIDATED
    // =========================
    // NOT a STATE+COUNCIL sum here. The STATE branch above is defined
    // entirely by OTHER_RECOVERIES_STATE_TYPES (Labour Cess, MDRRF, DMFT),
    // which is used elsewhere too — so CONSOLIDATED excludes it and shows
    // only the COUNCIL total.
    return getOtherRecoveries("COUNCIL", dateRange);
};

// 25. Other Deposits
// STATE:   same rule as Other Recoveries (STATE) — challanFromBill,
//          amountType in [Labour Cess, MDRRF, DMFT], sector STATE
// COUNCIL: challanFromBill (amountType in [CPF Council Share, CPF Contribution,
//          CPF Advance], sector COUNCIL) + Expenditure (majorHead 662, sector COUNCIL)
const getOtherDeposits = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.challanFromBill.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                amountType: { in: OTHER_RECOVERIES_STATE_TYPES },
                ...(dateRange ? { voucharDate: dateRange } : {}),
            },
            select: { amount: true },
        });

        return rows.reduce((s, r) => s + safeNum(r.amount), 0);
    }

    if (sector === "COUNCIL") {
        const [cfbRows, expenditureRows] = await Promise.all([
            prisma.challanFromBill.findMany({
                where: {
                    isActive: true,
                    sector: "COUNCIL",
                    amountType: { in: COUNCIL_OTHER_DEPOSITS_TYPES },
                    ...(dateRange ? { voucharDate: dateRange } : {}),
                },
                select: { amount: true },
            }),
            prisma.expenditure.findMany({
                where: {
                    isActive: true,
                    sector: "COUNCIL",
                    ...(dateRange ? { voucherDate: dateRange } : {}),
                },
                select: { grossAmount: true, majorHead: true },
            }),
        ]);

        const cfbTotal = cfbRows.reduce((s, r) => s + safeNum(r.amount), 0);

        const expenditureTotal = expenditureRows
            .filter((r) => headEquals(r.majorHead, 662))
            .reduce((s, r) => s + safeNum(r.grossAmount), 0);

        return cfbTotal + expenditureTotal;
    }

    // =========================
    // CONSOLIDATED
    // =========================
    // NOT a STATE+COUNCIL sum here. The STATE branch above is defined
    // entirely by OTHER_RECOVERIES_STATE_TYPES (Labour Cess, MDRRF, DMFT),
    // which is used elsewhere too — so CONSOLIDATED excludes it and shows
    // only the COUNCIL total.
    return getOtherDeposits("COUNCIL", dateRange);
};

// 26. Security Deposits Refunded
// STATE:   Expenditure (securityDeposit, earnestMoney, securityDepositsDeduction,
//          earnestMoneyDeduction), sector STATE — unchanged
// COUNCIL: Expenditure, majorHead 664, sector COUNCIL — sum grossAmount
const getSecurityDepositsRefunded = async (sector, dateRange) => {
    if (sector === "STATE") {
        const rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "STATE",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: {
                securityDeposit: true,
                earnestMoney: true,
                securityDepositsDeduction: true,
                earnestMoneyDeduction: true,
            },
        });

        return rows.reduce(
            (s, r) =>
                s + safeNum(r.securityDeposit) + safeNum(r.earnestMoney) +
                safeNum(r.securityDepositsDeduction) + safeNum(r.earnestMoneyDeduction),
            0
        );
    }

    if (sector === "COUNCIL") {
        let rows = await prisma.expenditure.findMany({
            where: {
                isActive: true,
                sector: "COUNCIL",
                ...(dateRange ? { voucherDate: dateRange } : {}),
            },
            select: { grossAmount: true, majorHead: true },
        });

        rows = rows.filter((r) => headEquals(r.majorHead, 664));

        return rows.reduce((s, r) => s + safeNum(r.grossAmount), 0);
    }

    const [stateTotal, councilTotal] = await Promise.all([
        getSecurityDepositsRefunded("STATE", dateRange),
        getSecurityDepositsRefunded("COUNCIL", dateRange),
    ]);
    return stateTotal + councilTotal;
};

// 31. Opening Cash Balance — kept for backward compatibility / other callers.
// NOTE: getStatement1Data no longer uses this to populate the statement's
// Opening Balance (Cash) row — Opening Balance is derived from the previous
// period's Closing Cash Balance instead. This function itself is unchanged.
const getOpeningCashBalance = async (sector, openingYear) => {
    const isConsolidated = !sector || sector === "CONSOLIDATED";

    const rows = await prisma.openingBalance.findMany({
        where: {
            isActive: true,
            month: 4,
            ...(openingYear ? { year: openingYear } : {}),
            ...(!isConsolidated ? { sector } : {}),
        },
        select: { amount: true },
    });

    return rows.reduce((sum, r) => sum + safeNum(r.amount), 0);
};

// 34. Closing Cash Balance — unchanged, not part of this scope.
// NOTE: this is a pure sum-over-range helper (net movement inside
// `dateRange`), not a true running balance. The period-column builder
// below passes it a cumulative "upto" range (lte only, no gte) when it
// needs the true balance as of a given date — see getUptoDateRange above.
const getClosingCashBalance = async (sector, dateRange) => {
    const isConsolidated = !sector || sector === "CONSOLIDATED";

    const [cashReceipts, challans] = await Promise.all([
        prisma.cashReceipt.findMany({
            where: {
                isActive: true,
                ...(!isConsolidated ? { sector } : {}),
                ...(dateRange ? { date: dateRange } : {}),
            },
            select: { rupeesInCash: true },
        }),
        prisma.challan.findMany({
            where: {
                isActive: true,
                ...(!isConsolidated ? { challanType: sector } : {}),
                ...(dateRange ? { challanDate: dateRange } : {}),
                NOT: {
                    OR: [
                        { counterfoilNo: null },
                        { counterfoilNo: "" },
                        { counterfoilNo: "0" },
                    ],
                },
            },
            select: { amount: true },
        }),
    ]);

    const cashTotal = cashReceipts.reduce((sum, r) => sum + safeNum(r.rupeesInCash), 0);
    const challanTotal = challans.reduce((sum, r) => sum + safeNum(r.amount), 0);

    const closingBalance = cashTotal - challanTotal;

    return closingBalance;
};

// FROZEN BOOTSTRAP — Treasury Balance as Cash Book (RECEIPT side).
// There is no transaction table to derive this from (unlike cash, which
// is a pure sum over cashReceipt/challan). Until closing balances are
// persisted per period (see discussion — a StatementPeriodClosing-style
// table keyed by statementName/sector/period), this seeds the
// Treasury Balance of the BASE financial year column (see
// BASE_FY_START_YEAR below). Later years roll forward from it.
//
// Deliberately NOT a live DB lookup: this value originated from challan
// KAAC-27-1615's amount at the time it was captured, but is hardcoded
// here so that editing/reducing that challan later does NOT change this
// statement's Treasury Balance — the two are intentionally decoupled.
// (KAAC-27-1615 itself is still excluded from Total Revenue Receipts
// (COUNCIL) above, to avoid double-counting it there.)
const TREASURY_BALANCE_RECEIPT_BOOTSTRAP_AMOUNT = 2961936280.00;

const getTreasuryBalanceReceiptBootstrap = async () => {
    return TREASURY_BALANCE_RECEIPT_BOOTSTRAP_AMOUNT;
};

// ─────────────────────────────────────────────────────────────
// SECTOR BREAKDOWN (CONSOLIDATED only)
// Computes just the Revenue/Capital receipt+expenditure+deficit+surplus
// figures for a single sector, so CONSOLIDATED can show COUNCIL and
// STATE as separate rows alongside the existing combined total rows.
// ─────────────────────────────────────────────────────────────
const computeRevenueCapitalForSector = async (sector, dateRange) => {
    const [revenueReceipts, revenueExpenditure, capitalReceipts, capitalExpenditure] =
        await Promise.all([
            getTotalRevenueReceipts(sector, dateRange),
            getTotalRevenueExpenditure(sector, dateRange),
            getTotalCapitalReceipts(sector, dateRange),
            getTotalCapitalExpenditure(sector, dateRange),
        ]);

    const revenueDiff = revenueReceipts - revenueExpenditure;
    const revenueDeficit = revenueDiff < 0 ? Math.abs(revenueDiff) : 0;
    const revenueSurplus = revenueDiff >= 0 ? revenueDiff : 0;

    const capitalDiff = capitalReceipts - capitalExpenditure;
    const capitalDeficit = capitalDiff < 0 ? Math.abs(capitalDiff) : 0;
    const capitalSurplus = capitalDiff >= 0 ? capitalDiff : 0;

    return {
        revenueReceipts,
        revenueExpenditure,
        revenueDeficit,
        revenueSurplus,
        capitalReceipts,
        capitalExpenditure,
        capitalDeficit,
        capitalSurplus,
    };
};

// ─────────────────────────────────────────────────────────────
// BUILD COLUMN HELPER
// ─────────────────────────────────────────────────────────────

const buildColumn = ({
    revenueReceipts,
    revenueExpenditure,
    capitalReceipts,
    capitalExpenditure,
    loanStateGovt,
    loanOtherSources,
    recoveriesLoans,
    recoveriesAdvances = 0,
    loanRepayGovt,
    loanRepayOther,
    disbursementLoans,
    disbursementAdvances = 0,
    taxesDeducted,
    securityDeducted,
    otherRecoveries,
    securityRefunded,
    otherDeposits,
    openingCashBalance,
    closingCashBalance,
    prevTreasuryBalance = 0,
    // Only feeds treasuryBalanceDisbursementSide (never the receipt side,
    // which stays anchored to prevTreasuryBalance / 0 as before). Used to
    // roll the previous column's own Treasury Balance (disbursement side)
    // into the current column's Treasury Balance.
    carryForwardTreasuryBalance = 0,
    // Feeds ONLY treasuryBalanceReceiptSide — independent of
    // prevTreasuryBalance/carryForwardTreasuryBalance, which remain
    // disbursement-side-only. Used to seed the receipt-side Treasury
    // Balance from a known bootstrap value, OR from the CONSOLIDATED
    // derived-from-previous-column value.
    receiptSideTreasuryBalance = 0,
    // CONSOLIDATED-only adjustment folded into Treasury Balance as Cash
    // Book (DISBURSEMENT side). Equal to
    // closingBalanceDiff = prevClosingCashBalance - currClosingCashBalance.
    // The base-year column always leaves this at its default of 0.
    treasuryBalanceDisbursementAdjustment = 0,
}) => {
    // ── Part I: Revenue ──────────────────────────────────────
    const revenueDiff = revenueReceipts - revenueExpenditure;
    const revenueDeficit = revenueDiff < 0 ? Math.abs(revenueDiff) : 0;
    const revenueSurplus = revenueDiff >= 0 ? revenueDiff : 0;

    // ── Part I: Capital ──────────────────────────────────────
    const capitalDiff = capitalReceipts - capitalExpenditure;
    const capitalDeficit = capitalDiff < 0 ? Math.abs(capitalDiff) : 0;
    const capitalSurplus = capitalDiff >= 0 ? capitalDiff : 0;

    // ── Part I: Debt ─────────────────────────────────────────
    const totalRecoveriesLoansAdvances = recoveriesLoans + recoveriesAdvances;
    const totalDisbursementLoansAdvances = disbursementLoans + disbursementAdvances;

    const totalReceiptPart1 =
        revenueReceipts +
        capitalReceipts +
        loanStateGovt +
        loanOtherSources +
        totalRecoveriesLoansAdvances;

    const totalDisbursementPart1 =
        revenueExpenditure +
        capitalExpenditure +
        loanRepayGovt +
        loanRepayOther +
        totalDisbursementLoansAdvances;

    // ── Part II: Deposit Fund ────────────────────────────────
    const fundsReceivedDeposits = 0;
    const expenditureAgainstDeposits = 0;

    const totalReceiptPart2 =
        fundsReceivedDeposits +
        taxesDeducted +
        securityDeducted +
        otherRecoveries;

    const totalDisbursementPart2 =
        expenditureAgainstDeposits +
        taxesDeducted +
        securityRefunded +
        otherDeposits;

    // ── Grand Totals ─────────────────────────────────────────
    const totalReceipts = totalReceiptPart1 + totalReceiptPart2;
    const totalDisbursements = totalDisbursementPart1 + totalDisbursementPart2;

    // ── Balances ─────────────────────────────────────────────
    const treasuryBalanceReceiptSide = receiptSideTreasuryBalance;
    const treasuryBalanceDisbursementSide =
        (totalReceipts - totalDisbursements) +
        prevTreasuryBalance +
        carryForwardTreasuryBalance +
        treasuryBalanceDisbursementAdjustment;

    const grandTotalReceipt =
        totalReceipts + openingCashBalance + treasuryBalanceReceiptSide;
    const grandTotalDisbursement =
        totalDisbursements + closingCashBalance + treasuryBalanceDisbursementSide;

    return {
        revenueReceipts,
        revenueExpenditure,
        revenueDeficit,
        revenueSurplus,
        capitalReceipts,
        capitalExpenditure,
        capitalDeficit,
        capitalSurplus,
        loanStateGovt,
        loanOtherSources,
        recoveriesLoans,
        recoveriesAdvances,
        totalRecoveriesLoansAdvances,
        totalReceiptPart1,
        loanRepayGovt,
        loanRepayOther,
        disbursementLoans,
        disbursementAdvances,
        totalDisbursementLoansAdvances,
        totalDisbursementPart1,
        fundsReceivedDeposits,
        taxesDeducted,
        securityDeducted,
        otherRecoveries,
        totalReceiptPart2,
        expenditureAgainstDeposits,
        taxesDeductedDisbursement: taxesDeducted,
        securityRefunded,
        otherDeposits,
        totalDisbursementPart2,
        totalReceipts,
        totalDisbursements,
        openingCashBalance,
        closingCashBalance,
        treasuryBalanceReceiptSide,
        treasuryBalanceDisbursementSide,
        grandTotalReceipt,
        grandTotalDisbursement,
    };
};

// ─────────────────────────────────────────────────────────────
// PERIOD COLUMN BUILDER (roll-forward chain)
//
// A column for a given period is ALWAYS computed the same way no matter
// whether it is shown as the "current" or the "previous" column of a
// statement. That is what guarantees that e.g. the 2025-26 column shown
// as "previous" in the 2026-27 statement is identical to the 2025-26
// column shown as "current" in the 2025-26 statement.
//
//   • BASE column (financial year starting on/before BASE_FY_START_YEAR,
//     or no `from` given):
//       - Opening Cash = Closing Cash = cumulative cash balance at end of
//         the period
//       - Treasury Balance receipt side = frozen bootstrap
//       - Treasury Balance disbursement side = (receipts - disbursements)
//         + frozen bootstrap
//       - no CONSOLIDATED adjustments
//
//   • ROLLED column (every later financial year) — built from the column
//     of the year before it:
//       - Opening Cash = previous column's Closing Cash
//       - Closing Cash = cumulative cash balance at end of this period
//       - CONSOLIDATED only: closingBalanceDiff = prevClosing - currClosing
//           diff > 0 → added to Other Deposits (disbursement side)
//           diff < 0 → abs(diff) added to Other Recoveries (receipt side)
//         and the same diff is added to Treasury Balance (disbursement side)
//       - Treasury Balance disbursement side carries forward the previous
//         column's disbursement-side Treasury Balance
//       - Treasury Balance receipt side:
//           CONSOLIDATED → previous column's disbursement-side Treasury Balance
//           STATE/COUNCIL → frozen bootstrap
// ─────────────────────────────────────────────────────────────

// First financial year (by start year, April–March) that is built as a BASE
// column. 2024 => FY 2024-25 is the base; FY 2025-26 onward is rolled
// forward from it.
const BASE_FY_START_YEAR = 2024;

// "2025-04-01" -> 2025, "2026-01-15" -> 2025, invalid/empty -> null
const getFyStartYear = (dateStr) => {
    if (!dateStr) return null;
    const s = String(dateStr);
    const year = Number(s.slice(0, 4));
    const month = Number(s.slice(5, 7));
    if (!year || !month) return null;
    return month >= 4 ? year : year - 1;
};

// All raw figures for ONE period (same getters / same filters as before).
const fetchPeriodValues = async (sector, from, to) => {
    const dateRange = getDateRangeFromParams(from, to);

    const [
        revenueReceipts,
        revenueExpenditure,
        capitalReceipts,
        capitalExpenditure,
        loanStateGovt,
        loanOtherSources,
        recoveriesLoans,
        recoveriesAdvances,
        loanRepayGovt,
        loanRepayOther,
        disbursementLoans,
        disbursementAdvances,
        taxesDeducted,
        securityDeducted,
        otherRecoveries,
        securityRefunded,
        otherDeposits,
        closingCashBalance,
    ] = await Promise.all([
        getTotalRevenueReceipts(sector, dateRange),
        getTotalRevenueExpenditure(sector, dateRange),
        getTotalCapitalReceipts(sector, dateRange),
        getTotalCapitalExpenditure(sector, dateRange),
        getLoanFromStateGovt(sector, dateRange),
        getLoanFromOtherSources(sector, dateRange),
        getRecoveriesOfLoans(sector, dateRange),
        getRecoveriesOfAdvances(sector, dateRange),
        getLoanRepayGovt(sector, dateRange),
        getLoanRepayOther(sector, dateRange),
        getDisbursementOfLoans(sector, dateRange),
        getDisbursementOfAdvances(sector, dateRange),
        getTaxesDeducted(sector, dateRange),
        getSecurityDepositsDeducted(sector, dateRange),
        getOtherRecoveries(sector, dateRange),
        getSecurityDepositsRefunded(sector, dateRange),
        getOtherDeposits(sector, dateRange),
        // Cumulative balance as of the END of this period (lte only, no
        // gte) — the TRUE running balance, not just this period's movement.
        getClosingCashBalance(sector, getUptoDateRange(to)),
    ]);

    return {
        revenueReceipts,
        revenueExpenditure,
        capitalReceipts,
        capitalExpenditure,
        loanStateGovt,
        loanOtherSources,
        recoveriesLoans,
        recoveriesAdvances,
        loanRepayGovt,
        loanRepayOther,
        disbursementLoans,
        disbursementAdvances,
        taxesDeducted,
        securityDeducted,
        otherRecoveries,
        securityRefunded,
        otherDeposits,
        closingCashBalance,
    };
};

// `knownPrevColumn` (optional): the already-built column of the year
// before this one. When omitted, it is built recursively (unless this is
// a BASE period).
const buildPeriodColumn = async (sector, from, to, knownPrevColumn = null) => {
    const isConsolidatedRequest = !sector || sector === "CONSOLIDATED";

    const [values, treasuryBalanceReceiptBootstrap] = await Promise.all([
        fetchPeriodValues(sector, from, to),
        getTreasuryBalanceReceiptBootstrap(),
    ]);

    let prevColumn = knownPrevColumn;

    if (!prevColumn) {
        const startYear = getFyStartYear(from);
        const isBase = startYear === null || startYear <= BASE_FY_START_YEAR;

        if (!isBase) {
            prevColumn = await buildPeriodColumn(
                sector,
                shiftYear(from, -1),
                shiftYear(to, -1)
            );
        }
    }

    // ── BASE column ─────────────────────────────────────────
    if (!prevColumn) {
        return buildColumn({
            ...values,
            openingCashBalance: values.closingCashBalance,
            closingCashBalance: values.closingCashBalance,
            prevTreasuryBalance: 0,
            carryForwardTreasuryBalance: treasuryBalanceReceiptBootstrap,
            receiptSideTreasuryBalance: treasuryBalanceReceiptBootstrap,
        });
    }

    // ── ROLLED column ───────────────────────────────────────
    const prevClosingCashBalance = prevColumn.closingCashBalance;
    const currClosingCashBalance = values.closingCashBalance;

    let adjustedOtherDeposits = values.otherDeposits;
    let adjustedOtherRecoveries = values.otherRecoveries;
    let closingBalanceDiff = 0;

    if (isConsolidatedRequest) {
        closingBalanceDiff = prevClosingCashBalance - currClosingCashBalance;

        if (closingBalanceDiff > 0) {
            adjustedOtherDeposits = values.otherDeposits + closingBalanceDiff;
        } else if (closingBalanceDiff < 0) {
            adjustedOtherRecoveries =
                values.otherRecoveries + Math.abs(closingBalanceDiff);
        }
    }

    return buildColumn({
        ...values,
        otherRecoveries: adjustedOtherRecoveries,
        otherDeposits: adjustedOtherDeposits,
        openingCashBalance: prevClosingCashBalance,
        closingCashBalance: currClosingCashBalance,
        prevTreasuryBalance: 0,
        carryForwardTreasuryBalance: prevColumn.treasuryBalanceDisbursementSide,
        receiptSideTreasuryBalance: isConsolidatedRequest
            ? prevColumn.treasuryBalanceDisbursementSide
            : treasuryBalanceReceiptBootstrap,
        treasuryBalanceDisbursementAdjustment: isConsolidatedRequest
            ? closingBalanceDiff
            : 0,
    });
};

// ─────────────────────────────────────────────────────────────
// MAIN SERVICE FUNCTION
// ─────────────────────────────────────────────────────────────

export const getStatement1Data = async (sector, from, to) => {
    try {
        logger.info(
            `Fetching Statement 1 for sector: ${sector ?? "ALL"}, from: ${from ?? "ALL"}, to: ${to ?? "ALL"}`
        );

        const currentDateRange = getDateRangeFromParams(from, to);

        // Previous period = same from/to window, shifted back one year.
        // Every condition (sector rules, majorHead filters, etc.) stays
        // identical — only the date range moves.
        const previousFrom = shiftYear(from, -1);
        const previousTo = shiftYear(to, -1);
        const previousDateRange = getDateRangeFromParams(previousFrom, previousTo);

        const isConsolidatedRequest = !sector || sector === "CONSOLIDATED";

        // Previous column — built by the same chain logic as any other
        // period, so it always matches what that year shows as "current".
        const prevColumn = await buildPeriodColumn(sector, previousFrom, previousTo);

        // Current column — rolled forward from the previous column.
        const currColumn = await buildPeriodColumn(sector, from, to, prevColumn);

        const fmt = (n) => Number(n ?? 0).toFixed(2);
        const pair = (key) => [fmt(prevColumn[key]), fmt(currColumn[key])];

        // ── Sector breakdown — CONSOLIDATED only ──────────────────
        // Computes COUNCIL and STATE separately (current + previous
        // period) so the frontend can show them as extra rows alongside
        // the combined CONSOLIDATED totals. null for STATE/COUNCIL-only
        // requests, since there's nothing to break down there.
        let sectorBreakdown = null;

        if (isConsolidatedRequest) {
            const [currCouncil, currState, prevCouncil, prevState] = await Promise.all([
                computeRevenueCapitalForSector("COUNCIL", currentDateRange),
                computeRevenueCapitalForSector("STATE", currentDateRange),
                computeRevenueCapitalForSector("COUNCIL", previousDateRange),
                computeRevenueCapitalForSector("STATE", previousDateRange),
            ]);

            const fmtBd = (n) => Number(n ?? 0).toFixed(2);
            const pairBd = (prevObj, currObj, key) => [fmtBd(prevObj[key]), fmtBd(currObj[key])];

            sectorBreakdown = {
                council: {
                    revenueReceipts: pairBd(prevCouncil, currCouncil, "revenueReceipts"),
                    revenueExpenditure: pairBd(prevCouncil, currCouncil, "revenueExpenditure"),
                    revenueDeficit: pairBd(prevCouncil, currCouncil, "revenueDeficit"),
                    revenueSurplus: pairBd(prevCouncil, currCouncil, "revenueSurplus"),
                    capitalReceipts: pairBd(prevCouncil, currCouncil, "capitalReceipts"),
                    capitalExpenditure: pairBd(prevCouncil, currCouncil, "capitalExpenditure"),
                    capitalDeficit: pairBd(prevCouncil, currCouncil, "capitalDeficit"),
                    capitalSurplus: pairBd(prevCouncil, currCouncil, "capitalSurplus"),
                },
                state: {
                    revenueReceipts: pairBd(prevState, currState, "revenueReceipts"),
                    revenueExpenditure: pairBd(prevState, currState, "revenueExpenditure"),
                    revenueDeficit: pairBd(prevState, currState, "revenueDeficit"),
                    revenueSurplus: pairBd(prevState, currState, "revenueSurplus"),
                    capitalReceipts: pairBd(prevState, currState, "capitalReceipts"),
                    capitalExpenditure: pairBd(prevState, currState, "capitalExpenditure"),
                    capitalDeficit: pairBd(prevState, currState, "capitalDeficit"),
                    capitalSurplus: pairBd(prevState, currState, "capitalSurplus"),
                },
            };
        }

        logger.info(
            `Statement 1 built successfully for sector: ${sector ?? "ALL"}`
        );

        return {
            financialYear: {
                current: from && to ? `${from} to ${to}` : "Current Period",
                previous: previousFrom && previousTo ? `${previousFrom} to ${previousTo}` : "Previous Period",
            },
            revenueReceipts: pair("revenueReceipts"),
            revenueExpenditure: pair("revenueExpenditure"),
            revenueDeficit: pair("revenueDeficit"),
            revenueSurplus: pair("revenueSurplus"),
            capitalReceipts: pair("capitalReceipts"),
            capitalExpenditure: pair("capitalExpenditure"),
            capitalDeficit: pair("capitalDeficit"),
            capitalSurplus: pair("capitalSurplus"),
            loanStateGovt: pair("loanStateGovt"),
            loanOtherSources: pair("loanOtherSources"),
            recoveriesLoans: pair("recoveriesLoans"),
            recoveriesAdvances: pair("recoveriesAdvances"),
            totalRecoveriesLoansAdvances: pair("totalRecoveriesLoansAdvances"),
            totalReceiptPart1: pair("totalReceiptPart1"),
            loanRepayGovt: pair("loanRepayGovt"),
            loanRepayOther: pair("loanRepayOther"),
            disbursementLoans: pair("disbursementLoans"),
            disbursementAdvances: pair("disbursementAdvances"),
            totalDisbursementLoansAdvances: pair("totalDisbursementLoansAdvances"),
            totalDisbursementPart1: pair("totalDisbursementPart1"),
            fundsReceivedDeposits: pair("fundsReceivedDeposits"),
            taxesDeducted: pair("taxesDeducted"),
            securityDeducted: pair("securityDeducted"),
            otherRecoveries: pair("otherRecoveries"),
            totalReceiptPart2: pair("totalReceiptPart2"),
            expenditureAgainstDeposits: pair("expenditureAgainstDeposits"),
            taxesDeductedDisbursement: pair("taxesDeductedDisbursement"),
            securityRefunded: pair("securityRefunded"),
            otherDeposits: pair("otherDeposits"),
            totalDisbursementPart2: pair("totalDisbursementPart2"),
            totalReceipts: pair("totalReceipts"),
            totalDisbursements: pair("totalDisbursements"),
            openingCashBalance: pair("openingCashBalance"),
            closingCashBalance: pair("closingCashBalance"),
            treasuryBalanceReceiptSide: pair("treasuryBalanceReceiptSide"),
            treasuryBalanceDisbursementSide: pair("treasuryBalanceDisbursementSide"),
            grandTotalReceipt: pair("grandTotalReceipt"),
            grandTotalDisbursement: pair("grandTotalDisbursement"),
            sectorBreakdown,
        };
    } catch (error) {
        logger.error(`Error fetching Statement 1 data: ${error.message}`);
        throw error;
    }
};