import type { ReportData, ReportPeriodKey } from "@/lib/report-types";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const INK: [number, number, number] = [20, 24, 33];
const MUTED: [number, number, number] = [110, 116, 130];
const FAINT: [number, number, number] = [150, 156, 168];
const LINE: [number, number, number] = [226, 229, 235];
const ZEBRA: [number, number, number] = [247, 248, 250];
const ACCENT: [number, number, number] = [37, 99, 235];
const POS: [number, number, number] = [22, 142, 90];
const NEG: [number, number, number] = [206, 55, 58];

interface Column {
  label: string;
  width: number;
  align?: "left" | "right";
  color?: (row: string[]) => [number, number, number];
}

export async function exportReportPdf(data: ReportData, period: ReportPeriodKey) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 44;
  const innerW = W - M * 2;
  let y = 56;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.setTextColor(...INK);
  doc.text("Relatório financeiro", M, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  y += 17;
  doc.text(data.periodLabel, M, y);

  y += 26;
  const stats: { label: string; value: string; color: [number, number, number] }[] = [
    { label: "Receita média / mês", value: brl(data.avgIncome), color: POS },
    { label: "Despesa média / mês", value: brl(data.avgExpense), color: NEG },
    { label: "Taxa de poupança", value: `${data.saveRate.toFixed(0)}%`, color: ACCENT },
  ];
  const gap = 12;
  const boxW = (innerW - gap * 2) / 3;
  const boxH = 56;
  stats.forEach((stat, i) => {
    const x = M + i * (boxW + gap);
    doc.setDrawColor(...LINE);
    doc.setFillColor(...ZEBRA);
    doc.roundedRect(x, y, boxW, boxH, 7, 7, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...FAINT);
    doc.text(stat.label.toUpperCase(), x + 12, y + 20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...stat.color);
    doc.text(stat.value, x + 12, y + 42);
  });
  y += boxH + 30;

  const drawTable = (title: string, columns: Column[], rows: string[][]) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(title, M, y);
    y += 14;

    const rowH = 22;
    const xs: number[] = [];
    let cx = M;
    for (const col of columns) {
      xs.push(cx);
      cx += col.width;
    }

    doc.setFillColor(...ACCENT);
    doc.rect(M, y, innerW, rowH, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    columns.forEach((col, i) => {
      const tx = col.align === "right" ? xs[i] + col.width - 8 : xs[i] + 8;
      doc.text(col.label.toUpperCase(), tx, y + 14, { align: col.align === "right" ? "right" : "left" });
    });
    y += rowH;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    rows.forEach((row, r) => {
      if (r % 2 === 1) {
        doc.setFillColor(...ZEBRA);
        doc.rect(M, y, innerW, rowH, "F");
      }
      columns.forEach((col, i) => {
        const color = col.color?.(row) ?? INK;
        doc.setTextColor(...color);
        const tx = col.align === "right" ? xs[i] + col.width - 8 : xs[i] + 8;
        doc.text(row[i], tx, y + 14, { align: col.align === "right" ? "right" : "left" });
      });
      y += rowH;
    });

    doc.setDrawColor(...LINE);
    doc.rect(M, y - rowH * rows.length - rowH, innerW, rowH * (rows.length + 1));
    y += 28;
  };

  const flowCols: Column[] = [
    { label: "Mês", width: innerW * 0.28 },
    { label: "Receitas", width: innerW * 0.24, align: "right", color: () => POS },
    { label: "Despesas", width: innerW * 0.24, align: "right", color: () => NEG },
    { label: "Saldo", width: innerW * 0.24, align: "right", color: (row) => (row[4] === "neg" ? NEG : INK) },
  ];
  const flowRows = data.flow.map((f) => {
    const net = f.income - f.expense;
    return [f.m, brl(f.income), brl(f.expense), brl(net), net < 0 ? "neg" : "pos"];
  });
  drawTable("Fluxo de caixa", flowCols, flowRows);

  if (data.categories.length > 0) {
    const catCols: Column[] = [
      { label: "Categoria", width: innerW * 0.5 },
      { label: "Gasto", width: innerW * 0.25, align: "right" },
      {
        label: "vs mês anterior",
        width: innerW * 0.25,
        align: "right",
        color: (row) => (row[3] === "up" ? NEG : row[3] === "down" ? POS : FAINT),
      },
    ];
    const catRows = data.categories.map((c) => {
      const delta = c.prev > 0 ? ((c.value - c.prev) / c.prev) * 100 : null;
      const tag = delta == null ? "—" : `${delta >= 0 ? "+" : ""}${delta.toFixed(0)}%`;
      const dir = delta == null || Math.abs(delta) < 0.5 ? "flat" : delta > 0 ? "up" : "down";
      return [c.name, brl(c.value), tag, dir];
    });
    drawTable(`Categorias · ${data.refMonthLabel}`, catCols, catRows);
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...FAINT);
  const stamp = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  doc.text(`Gerado em ${stamp} · Minhas Finanças`, M, doc.internal.pageSize.getHeight() - 32);

  doc.save(`relatorio-${period}.pdf`);
}
