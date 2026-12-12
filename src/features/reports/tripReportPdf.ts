import jsPDF from "jspdf";
import type { HistoryTrip } from "../history/api";
import type { TripReportTotals } from "./entityReportTotals";
import type { ReportFieldSelection } from "./reportFieldConfig";
import { tripReportTotalLines } from "./reportTotalsDisplay";
import {
  buildReportCardLines,
  maxBodyLineCount,
} from "./tripReportCardLayout";
import { reportFmtDate, toTripReportRow } from "./tripReportFormat";
import {
  createInwayLogoPngDataUrl,
  createInwayWatermarkPngDataUrl,
  createRightLineLogoPngDataUrl,
  createRightLineWatermarkPngDataUrl,
  createMaeglerLogoPngDataUrl,
  createMaeglerWatermarkPngDataUrl,
  isInwayOwner,
  isRightLineOwner,
  isMaeglerOwner,
} from "../../lib/brand";

export type TripReportPdfOptions = {
  title?: string;
  subtitle?: string;
  resolveAgencyLabel?: (agencyName?: string) => string;
  fieldSelection: ReportFieldSelection;
  totalsSelection?: Record<string, boolean>;
  tripSource?: "vehicle" | "bulk";
  reportTotals?: TripReportTotals | null;
  fileName?: string;
};

export function downloadTripReportPdf(
  trips: HistoryTrip[],
  options: TripReportPdfOptions,
): void {
  if (!trips.length) {
    throw new Error("No trips to export.");
  }

  const title = options.title ?? "Trip Report";
  const resolveAgencyLabel = options.resolveAgencyLabel ?? ((n) => n ?? "N/A");
  const fieldSelection = options.fieldSelection;

  const doc = new jsPDF("p", "mm", "a4");
  const leftX = 14;
  const rightX = 196;
  const pageBottomY = 280;
  let y = 16;

  const fmtDate = reportFmtDate;
  const pageWidth = rightX - leftX;
  const lineH = 5;

  const textWidth = (txt: string): number => doc.getTextWidth(txt);

  const truncateToWidth = (txt: string, maxW: number): string => {
    const s = String(txt ?? "");
    if (textWidth(s) <= maxW) return s;
    const ell = "…";
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const candidate = s.slice(0, mid).trimEnd() + ell;
      if (textWidth(candidate) <= maxW) lo = mid + 1;
      else hi = mid;
    }
    const cut = Math.max(0, lo - 1);
    return s.slice(0, cut).trimEnd() + ell;
  };

  const pageW = 210;
  const pageH = 297;
  const inway = isInwayOwner();
  const rightline = isRightLineOwner();
  const maegler = isMaeglerOwner();

  // Background: Large Translucent Logo Watermark (Inway Cabs, Right Line & Mægler)
  const watermarkData = rightline
    ? createRightLineWatermarkPngDataUrl(600, 0.085)
    : maegler
    ? createMaeglerWatermarkPngDataUrl(600, 0.075)
    : inway
    ? createInwayWatermarkPngDataUrl(600, 0.085)
    : "";

  const drawWatermark = () => {
    if (watermarkData) {
      const wmSize = 135;
      const wmX = (pageW - wmSize) / 2;
      const wmY = (pageH - wmSize) / 2;
      doc.addImage(watermarkData, "PNG", wmX, wmY, wmSize, wmSize);
    }
  };

  // Watermark on page 1
  drawWatermark();

  const ensureSpace = (needed: number) => {
    if (y + needed <= pageBottomY) return;
    doc.addPage();
    drawWatermark();
    y = 16;
  };

  const writeText = (
    text: string,
    x: number,
    yPos: number,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number] },
  ) => {
    const size = opts?.size ?? 10;
    const bold = opts?.bold ?? false;
    const color = opts?.color ?? [15, 23, 42];
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(text, x, yPos);
  };

  const writeDetailRow = (
    label: string,
    value: string,
    x: number,
    yPos: number,
    maxValueW: number,
  ) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    const labelW = Math.max(18, textWidth(label) + 2);
    writeText(label, x, yPos, { size: 9, bold: true });
    writeText(truncateToWidth(value, maxValueW), x + labelW, yPos, {
      size: 9,
      bold: false,
    });
  };

  if (rightline || inway || maegler) {
    const logoData = rightline
      ? createRightLineLogoPngDataUrl(400)
      : maegler
      ? createMaeglerLogoPngDataUrl(400)
      : createInwayLogoPngDataUrl(400);
    if (maegler) {
      if (logoData) {
        doc.addImage(logoData, "PNG", leftX, y - 4, 12, 12);
      }
      doc.setFont("times", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text("m", leftX + 16, y + 2);
      const mW = doc.getTextWidth("m");
      doc.setTextColor(238, 10, 10);
      doc.text("æ", leftX + 16 + mW, y + 2);
      const aeW = doc.getTextWidth("æ");
      doc.setTextColor(15, 23, 42);
      doc.text("gler", leftX + 16 + mW + aeW, y + 2);

      doc.setFontSize(8.5);
      doc.setFont("times", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text("Tours and Travels", leftX + 16, y + 6);
      y += 16;
    } else {
      if (logoData) {
        doc.addImage(logoData, "PNG", leftX, y - 4, 12, 12);
      } else {
        doc.setFillColor(10, 10, 10);
        doc.roundedRect(leftX, y - 4, 12, 12, 2, 2, "F");
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(rightline ? "RIGHT LINE" : "INWAY CABS", leftX + 16, y + 2);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text(
        rightline ? "The Travel Expert" : "Fleet Operations",
        leftX + 16,
        y + 6,
      );
      y += 16;
    }
  }

  writeText(title, leftX, y, { size: 18, bold: true });
  const tripsLabel = `Total Trips: ${trips.length}`;
  writeText(tripsLabel, rightX - textWidth(tripsLabel), y + 2, {
    size: 11,
    bold: true,
  });

  y += 8;
  writeText(`Generated on: ${fmtDate(new Date())}`, leftX, y, {
    size: 10,
    color: [51, 65, 85],
  });
  y += 6;
  if (options.subtitle?.trim()) {
    writeText(options.subtitle.trim(), leftX, y, {
      size: 10,
      color: [71, 85, 105],
    });
    y += 6;
  }

  const totalLines =
    options.reportTotals
      ? tripReportTotalLines(options.reportTotals, options.totalsSelection)
      : [];
  if (totalLines.length > 0) {
    y += 2;
    writeText("Report totals", leftX, y, {
      size: 10,
      bold: true,
      color: [71, 85, 105],
    });
    y += 5;
    const colGap = 6;
    const colW = (pageWidth - colGap) / 2;
    const rowH = 5;
    for (let i = 0; i < totalLines.length; i++) {
      const line = totalLines[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = leftX + col * (colW + colGap);
      const rowY = y + row * rowH;
      writeText(`${line.label}:`, x, rowY, {
        size: 9,
        bold: false,
        color: [71, 85, 105],
      });
      const val = line.value;
      writeText(val, x + colW - textWidth(val), rowY, {
        size: 9,
        bold: Boolean(line.emphasize),
      });
    }
    y += Math.ceil(totalLines.length / 2) * rowH + 4;
  }

  doc.setDrawColor(60, 60, 60);
  doc.line(leftX, y, rightX, y);
  y += 12;

  writeText("Trip Details", leftX, y, { size: 14, bold: true });
  y += 8;

  trips.forEach((trip, idx) => {
    const row = toTripReportRow(trip, resolveAgencyLabel);
    const lines = buildReportCardLines(row, fieldSelection, options.tripSource ?? "vehicle");
    const bodyRows = maxBodyLineCount(lines);

    const cardPadX = 3;
    const colTripX = leftX + cardPadX;
    const colDriverX = leftX + 86;
    const colVehicleX = leftX + 136;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);

    let extraHeaderH = 0;
    const vehicleLine = lines.header.find((h) => h.label.startsWith("Vehicle"));
    if (vehicleLine) {
      const vehicleValX = colVehicleX + textWidth("Vehicle:") + 3;
      const vehicleMaxW = rightX - cardPadX - vehicleValX;
      const vehicleLines = doc
        .splitTextToSize(String(vehicleLine.value), Math.max(10, vehicleMaxW))
        .slice(0, 2) as string[];
      extraHeaderH = Math.max(0, vehicleLines.length - 1) * 4.6;
    }

    const bodyH = Math.max(0, bodyRows - 1) * lineH;
    const cardH = 22 + extraHeaderH + bodyH + (bodyRows > 0 ? 12 : 4);

    ensureSpace(cardH + 6);

    doc.setDrawColor(200, 200, 200);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(leftX, y - 2, pageWidth, cardH, 2, 2, "S");

    const headerY = y + 4;
    writeText(`Trip ${idx + 1}: ${row.tripNumber}`, colTripX, headerY, {
      size: 10,
      bold: true,
    });

    const driverLine = lines.header.find((h) => h.label.startsWith("Driver"));
    if (driverLine) {
      writeText("Driver:", colDriverX, headerY, { size: 9, bold: true });
      const driverValX = colDriverX + textWidth("Driver:") + 3;
      const driverMaxW = colVehicleX - driverValX - 2;
      writeText(
        truncateToWidth(driverLine.value, driverMaxW),
        driverValX,
        headerY,
        { size: 9 },
      );
    }

    if (vehicleLine) {
      writeText("Vehicle:", colVehicleX, headerY, { size: 9, bold: true });
      const vehicleValX = colVehicleX + textWidth("Vehicle:") + 3;
      const vehicleMaxW = rightX - cardPadX - vehicleValX;
      const vehicleLines = doc
        .splitTextToSize(String(vehicleLine.value), Math.max(10, vehicleMaxW))
        .slice(0, 2) as string[];
      vehicleLines.forEach((ln, i) => {
        writeText(ln, vehicleValX, headerY + i * 4.6, { size: 9 });
      });
    }

    if (bodyRows > 0) {
      doc.setDrawColor(220, 220, 220);
      const dividerY = y + 7 + extraHeaderH;
      doc.line(leftX + 3, dividerY, rightX - 3, dividerY);

      const rowY1 = dividerY + 5;
      const leftColX = leftX + 3;
      const midColX = leftX + 82;
      const rightColX = leftX + 132;
      const leftValMaxW = midColX - (leftColX + 26) - 4;
      const midValMaxW = rightColX - (midColX + 26) - 4;

      for (let i = 0; i < bodyRows; i++) {
      const yRow = rowY1 + i * lineH;
      const leftLn = lines.left[i];
      const midLn = lines.middle[i];
      const rightLn = lines.right[i];

      if (leftLn) {
        writeDetailRow(
          leftLn.label,
          leftLn.value,
          leftColX,
          yRow,
          leftValMaxW,
        );
      }
      if (midLn) {
        writeDetailRow(midLn.label, midLn.value, midColX, yRow, midValMaxW);
      }
      if (rightLn) {
        if (rightLn.label === "Cab Cost") {
          writeText("Cab Cost", rightColX, yRow, { size: 9, bold: true });
          writeText(
            String(rightLn.value),
            rightColX + textWidth("Cab Cost") + 4,
            yRow,
            { size: 9 },
          );
        } else {
          writeDetailRow(
            rightLn.label,
            rightLn.value,
            rightColX,
            yRow,
            rightX - rightColX - 8,
          );
        }
      }
      }
    }

    y += cardH + 6;
  });

  const today = fmtDate(new Date()).replaceAll("/", "-");
  const safeTitle = title.replace(/[^\w\s-]/g, "").trim() || "Trip-Report";
  const defaultFileName = `${safeTitle} ${today}`;
  const rawFileName = options.fileName?.trim() || defaultFileName;
  const cleanBase =
    rawFileName
      .replace(/\.pdf$/i, "")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim() || "Trip-Report";
  doc.save(`${cleanBase}.pdf`);
}
