import type { Locale } from "@/i18n/config";
import type { TaxCell, TaxSection } from "@/lib/tax-export";

type Rgb = [number, number, number];

const TEXT: Rgb = [24, 22, 38];
const MUTED: Rgb = [104, 100, 124];
const FAINT: Rgb = [150, 146, 168];
const LINE: Rgb = [228, 225, 238];
const ZEBRA: Rgb = [248, 246, 253];
const ACCENT: Rgb = [108, 64, 222];
const ACCENT_SOFT: Rgb = [241, 236, 255];
const NEG: Rgb = [206, 55, 58];

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface TaxPdfLabels {
  title: string;
  subtitle: string;
  disclaimer: string;
  empty: string;
  generatedOn: (date: string) => string;
  page: (page: number, total: number) => string;
}

export async function exportTaxPdf(sections: TaxSection[], labels: TaxPdfLabels, locale: Locale, fileName: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const innerW = W - M * 2;
  const bottom = H - 46;
  const rowH = 20;
  let y = 52;

  const fit = (text: string, width: number) => {
    if (doc.getTextWidth(text) <= width) return text;
    let cut = text;
    while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > width) cut = cut.slice(0, -1);
    return `${cut}…`;
  };

  const ensure = (height: number) => {
    if (y + height <= bottom) return false;
    doc.addPage();
    y = 48;
    return true;
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...TEXT);
  doc.text(labels.title, M, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text(labels.subtitle, M, y);
  y += 18;

  doc.setFontSize(9);
  const disclaimer = doc.splitTextToSize(labels.disclaimer, innerW - 24) as string[];
  const boxH = disclaimer.length * 11.5 + 16;
  doc.setFillColor(...ACCENT_SOFT);
  doc.roundedRect(M, y, innerW, boxH, 6, 6, "F");
  doc.setTextColor(...ACCENT);
  doc.text(disclaimer, M + 12, y + 15);
  y += boxH + 22;

  const cellText = (cell: TaxCell, money: boolean) => {
    if (cell == null) return "—";
    if (typeof cell === "number") return money ? brl(cell) : String(cell);
    return cell;
  };

  for (const section of sections) {
    doc.setFontSize(8.5);
    const note = doc.splitTextToSize(section.note, innerW) as string[];
    ensure(16 + note.length * 10.5 + rowH * 2 + 10);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(...TEXT);
    doc.text(section.title, M, y);
    y += 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(note, M, y);
    y += note.length * 10.5 + 4;

    const totalWeight = section.columns.reduce((sum, column) => sum + column.weight, 0);
    const widths = section.columns.map((column) => (column.weight / totalWeight) * innerW);
    const xs = widths.map((_, index) => M + widths.slice(0, index).reduce((sum, width) => sum + width, 0));

    const drawHeader = () => {
      doc.setFillColor(...ACCENT);
      doc.rect(M, y, innerW, rowH, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      section.columns.forEach((column, index) => {
        const label = fit(column.label.toUpperCase(), widths[index] - 12);
        if (column.money) doc.text(label, xs[index] + widths[index] - 6, y + 13, { align: "right" });
        else doc.text(label, xs[index] + 6, y + 13);
      });
      y += rowH;
    };

    const drawRow = (row: TaxCell[], index: number, bold: boolean) => {
      if (ensure(rowH)) drawHeader();
      if (bold) {
        doc.setDrawColor(...LINE);
        doc.line(M, y, M + innerW, y);
      } else if (index % 2 === 1) {
        doc.setFillColor(...ZEBRA);
        doc.rect(M, y, innerW, rowH, "F");
      }
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(8.5);
      section.columns.forEach((column, col) => {
        const cell = row[col];
        const money = Boolean(column.money);
        doc.setTextColor(...(money && typeof cell === "number" && cell < 0 ? NEG : cell == null ? FAINT : TEXT));
        const text = fit(cellText(cell, money), widths[col] - 12);
        if (money) doc.text(text, xs[col] + widths[col] - 6, y + 13.5, { align: "right" });
        else doc.text(text, xs[col] + 6, y + 13.5);
      });
      y += rowH;
    };

    drawHeader();
    if (section.rows.length === 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...FAINT);
      doc.text(labels.empty, M + 6, y + 13.5);
      y += rowH;
    } else {
      section.rows.forEach((row, index) => drawRow(row, index, false));
      if (section.total) drawRow(section.total, 0, true);
    }
    y += 24;
  }

  const stamp = new Date().toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric" });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...FAINT);
    doc.text(labels.generatedOn(stamp), M, H - 24);
    doc.text(labels.page(page, pages), W - M, H - 24, { align: "right" });
  }

  doc.save(fileName);
}
