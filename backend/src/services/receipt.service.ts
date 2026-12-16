import PDFDocument from "pdfkit";
import { env } from "../config/env.js";

export interface ReceiptData {
  receiptNo: string;
  paidAt: Date;
  studentName: string;
  studentPhone?: string | null | undefined;
  studentEmail: string;
  planName: string;
  instrument: string;
  durationDays: number;
  classesPerWeek: number;
  amountPaise: number;
  method?: string | null | undefined;
  razorpayPaymentId?: string | null | undefined;
}

/** "CAD-20261216-3F9A1C": date + last 6 of the payment id. Stable for the same payment. */
export function receiptNumber(paymentId: string, paidAt: Date): string {
  const ist = new Date(paidAt.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
  return `CAD-${ist}-${paymentId.slice(-6).toUpperCase()}`;
}

// The built-in PDF fonts have no ₹ glyph, so amounts use "Rs.".
const rupees = (paise: number) =>
  `Rs. ${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const istDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function paymentMethod(m?: string | null): string {
  if (!m) return "Online";
  return m.length <= 3 ? m.toUpperCase() : cap(m);
}

/** A plain payment receipt (the academy is not GST registered, so no tax lines). */
export function renderReceipt(data: ReceiptData): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: `Receipt ${data.receiptNo}` } });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const ink = "#10141D";
  const muted = "#5B6472";
  const rule = "#E2E5EA";

  const hr = () => {
    doc.moveDown(0.8);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor(rule).stroke();
    doc.moveDown(0.8);
  };

  const row = (label: string, value: string) => {
    const y = doc.y;
    doc.font("Helvetica").fontSize(10).fillColor(muted).text(label, left, y, { width: width * 0.4 });
    doc.font("Helvetica").fontSize(10).fillColor(ink).text(value, left + width * 0.4, y, { width: width * 0.6, align: "right" });
    doc.moveDown(0.5);
  };

  // Header
  doc.font("Helvetica-Bold").fontSize(18).fillColor(ink).text(env.ACADEMY_NAME, left, doc.y);
  if (env.ACADEMY_CONTACT) doc.font("Helvetica").fontSize(9).fillColor(muted).text(env.ACADEMY_CONTACT);
  doc.moveDown(1.5);
  doc.font("Helvetica").fontSize(12).fillColor(ink).text("Payment receipt");
  hr();

  row("Receipt number", data.receiptNo);
  row("Date", istDate(data.paidAt));
  hr();

  row("Student", data.studentName);
  if (data.studentPhone) row("Phone", `+91 ${data.studentPhone}`);
  row("Email", data.studentEmail);
  hr();

  row("Plan", `${cap(data.instrument)} · ${data.planName}`);
  row("Classes", `${data.classesPerWeek} per week, live on Google Meet`);
  row("Validity", `${data.durationDays} days`);
  hr();

  row("Paid by", paymentMethod(data.method));
  if (data.razorpayPaymentId) row("Payment ID", data.razorpayPaymentId);
  doc.moveDown(0.5);

  const y = doc.y;
  doc.font("Helvetica-Bold").fontSize(12).fillColor(ink).text("Amount paid", left, y, { width: width * 0.5 });
  doc.font("Helvetica-Bold").fontSize(12).fillColor(ink).text(rupees(data.amountPaise), left + width * 0.5, y, {
    width: width * 0.5,
    align: "right",
  });

  doc.moveDown(3);
  doc.font("Helvetica").fontSize(8).fillColor(muted).text("This is a computer-generated receipt and needs no signature.", left, doc.y, {
    width,
  });

  doc.end();
  return doc;
}
