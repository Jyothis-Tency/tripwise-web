import jsPDF from "jspdf";
import { accountName, type AccountRow, type AccountStatement } from "./api";
import { fmtDate } from "../expenses/tripDates";

/** Statements read oldest first. The API returns newest first. */
function chronological(rows: AccountRow[]): AccountRow[] {
  return [...rows].reverse();
}

function sourceLabel(r: AccountRow): string {
  if (r.direction === "transfer") return "Transfer";
  return r.source === "trip" ? "Trip" : "Personal";
}

type Names = { key: string; name: string }[];

function accountText(r: AccountRow, names: Names, arrow = "→"): string {
  return r.direction === "transfer" && r.toAccount
    ? `${accountName(names, r.account)} ${arrow} ${accountName(names, r.toAccount)}`
    : accountName(names, r.account);
}

function details(r: AccountRow): string {
  return [r.label, r.partyName].filter(Boolean).join(" - ");
}

/** CSV cell: quoted, and neutralised so spreadsheets never run user text as a formula. */
function csvCell(value: string | number): string {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function amountCell(n: number): string {
  return n ? n.toFixed(2) : "";
}

export function buildAccountsCsv(statement: AccountStatement): string {
  const header = [
    "Date",
    "Source",
    "Details",
    "Notes",
    "Account",
    "Money in",
    "Money out",
    "Balance",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const r of chronological(statement.rows)) {
    const isTransfer = r.direction === "transfer";
    lines.push(
      [
        csvCell(r.dayKey),
        csvCell(sourceLabel(r)),
        csvCell(details(r)),
        csvCell(r.notes),
        csvCell(accountText(r, statement.accounts)),
        // a transfer is neither income nor expense
        csvCell(!isTransfer && r.direction === "in" ? amountCell(r.amount) : ""),
        csvCell(!isTransfer && r.direction === "out" ? amountCell(r.amount) : ""),
        csvCell(r.runningBalance.toFixed(2)),
      ].join(","),
    );
  }
  // BOM so Excel opens non-ASCII names correctly
  const bom = String.fromCharCode(0xfeff);
  const eol = String.fromCharCode(13, 10); // CRLF, what Excel expects
  return bom + lines.join(eol) + eol;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function downloadAccountsCsv(statement: AccountStatement) {
  download(
    new Blob([buildAccountsCsv(statement)], { type: "text/csv;charset=utf-8" }),
    `accounts-statement-${stamp()}.csv`,
  );
}

/* ── PDF ─────────────────────────────────────────────────── */

function pdfMoney(n: number): string {
  // jsPDF's built-in fonts have no ₹ glyph, so use "Rs."
  const v = Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${n < 0 ? "-" : ""}Rs. ${v}`;
}

export function downloadAccountsPdf(
  statement: AccountStatement,
  meta: { periodLabel: string; filterLabel: string },
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const generated = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  // Column layout (x offsets) - amounts are right aligned
  const cols = {
    date: margin,
    source: margin + 70,
    details: margin + 125,
    account: margin + 430,
    inR: margin + 600,
    outR: margin + 690,
    balR: pageW - margin,
  };

  let y = margin;

  const drawHeader = () => {
    doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(30, 41, 59);
    doc.text("Accounts statement", margin, y);
    y += 16;
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(100, 116, 139);
    doc.text(`Period: ${meta.periodLabel}   |   Filter: ${meta.filterLabel}`, margin, y);
    y += 12;
    doc.text(`Generated ${generated} IST`, margin, y);
    y += 18;
  };

  const drawBalances = () => {
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(30, 41, 59);
    doc.text(`Money you have: ${pdfMoney(statement.currentBalance)}`, margin, y);
    y += 14;
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(71, 85, 105);
    // every account still in use (archived ones only while they hold money)
    const parts = statement.accounts
      .filter((a) => !a.archived || Math.abs(a.balance ?? 0) >= 0.01)
      .map((a) => `${a.name} ${pdfMoney(a.balance ?? 0)}`)
      .join("    ");
    const wrapped = doc.splitTextToSize(parts, pageW - margin * 2) as string[];
    doc.text(wrapped, margin, y);
    y += (wrapped.length - 1) * 11;
    y += 14;
    const s = statement.summary;
    doc.text(
      `In this view - Money in ${pdfMoney(s.totalIn)}   Money out ${pdfMoney(s.totalOut)}   ` +
        `(Trip in ${pdfMoney(s.tripIn)}, out ${pdfMoney(s.tripOut)}; Personal in ${pdfMoney(s.personalIn)}, out ${pdfMoney(s.personalOut)})`,
      margin,
      y,
    );
    y += 20;
  };

  const drawTableHead = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 11, pageW - margin * 2, 18, "F");
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(71, 85, 105);
    doc.text("DATE", cols.date, y);
    doc.text("SOURCE", cols.source, y);
    doc.text("DETAILS", cols.details, y);
    doc.text("ACCOUNT", cols.account, y);
    doc.text("MONEY IN", cols.inR, y, { align: "right" });
    doc.text("MONEY OUT", cols.outR, y, { align: "right" });
    doc.text("BALANCE", cols.balR, y, { align: "right" });
    y += 16;
  };

  const footer = (page: number, total: number) => {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(148, 163, 184);
    doc.text(`Page ${page} of ${total}`, pageW - margin, pageH - 18, { align: "right" });
  };

  drawHeader();
  drawBalances();
  drawTableHead();

  const rows = chronological(statement.rows);
  if (rows.length === 0) {
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(100, 116, 139);
    doc.text("No transactions for these filters.", margin, y + 8);
  }

  for (const r of rows) {
    const text = [details(r), r.notes].filter(Boolean).join(" - ");
    const lines = doc.splitTextToSize(text, 290) as string[];
    const rowH = Math.max(14, lines.length * 11 + 3);

    if (y + rowH > pageH - 40) {
      doc.addPage();
      y = margin;
      drawTableHead();
    }

    const isTransfer = r.direction === "transfer";
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(30, 41, 59);
    doc.text(fmtDate(r.dayKey), cols.date, y);
    doc.text(sourceLabel(r), cols.source, y);
    doc.text(lines, cols.details, y);
    doc.text(accountText(r, statement.accounts, "to"), cols.account, y);
    if (!isTransfer && r.direction === "in") {
      doc.setTextColor(5, 150, 105).text(pdfMoney(r.amount), cols.inR, y, { align: "right" });
    }
    if (!isTransfer && r.direction === "out") {
      doc.setTextColor(225, 29, 72).text(pdfMoney(r.amount), cols.outR, y, { align: "right" });
    }
    doc.setTextColor(r.runningBalance < 0 ? 225 : 30, r.runningBalance < 0 ? 29 : 41, r.runningBalance < 0 ? 72 : 59);
    doc.text(pdfMoney(r.runningBalance), cols.balR, y, { align: "right" });

    doc.setDrawColor(226, 232, 240).line(margin, y + rowH - 9, pageW - margin, y + rowH - 9);
    y += rowH;
  }

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    footer(i, total);
  }
  doc.save(`accounts-statement-${stamp()}.pdf`);
}
