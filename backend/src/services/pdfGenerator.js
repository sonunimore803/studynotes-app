import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { env } from "../config/env.js";

/**
 * Generates an authentic multi-page StudyNotes PDF file inside the protected storage directory.
 * Returns { fileName, fileSizeBytes, pageCount }.
 */
export async function generateSampleStudyPdf({
  fileName,
  className,
  subject,
  chapterNumber,
  chapterTitle,
  contentType,
  title,
  sections,
}) {
  fs.mkdirSync(env.paths.pdfDir, { recursive: true });
  const targetPath = path.join(env.paths.pdfDir, fileName);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      bufferPages: true,
      info: {
        Title: title,
        Author: "StudyNotes Academic Team (studynotes.space)",
        Subject: `Class ${className} ${subject} — ${chapterTitle}`,
      },
    });

    const stream = fs.createWriteStream(targetPath);
    doc.pipe(stream);

    const isBoardQs = contentType === "board_questions";
    const typeLabel = isBoardQs ? "IMPORTANT BOARD QUESTIONS" : "CHAPTER REVISION NOTES";

    const drawHeader = () => {
      doc.save();
      doc.rect(0, 0, doc.page.width, 72).fill("#0B0A08");
      doc.rect(0, 70, doc.page.width, 2).fill("#D4AF37");
      doc
        .fillColor("#E6C25A")
        .font("Helvetica-Bold")
        .fontSize(15)
        .text("STUDYNOTES", 48, 20);
      doc
        .fillColor("#A8A29E")
        .font("Helvetica")
        .fontSize(9)
        .text(`studynotes.space  •  Class ${className}  •  ${subject}  •  ${typeLabel}`, 48, 41);
      doc.restore();
      doc.y = 92;
    };

    drawHeader();

    // Title Banner
    doc
      .fillColor("#171512")
      .font("Helvetica-Bold")
      .fontSize(19)
      .text(`Chapter ${chapterNumber}: ${chapterTitle}`, { align: "left" });

    doc
      .moveDown(0.3)
      .fillColor("#8F6816")
      .font("Helvetica-Bold")
      .fontSize(11)
      .text(title);

    doc
      .moveDown(0.5)
      .strokeColor("#D4AF37")
      .lineWidth(1)
      .moveTo(48, doc.y)
      .lineTo(doc.page.width - 48, doc.y)
      .stroke();

    doc.moveDown(0.8);

    sections.forEach((section, index) => {
      if (doc.y > doc.page.height - 150) {
        doc.addPage();
        drawHeader();
      }

      doc
        .fillColor("#0B0A08")
        .font("Helvetica-Bold")
        .fontSize(13)
        .text(`${index + 1}. ${section.heading}`);

      doc.moveDown(0.35);

      section.points.forEach((pt) => {
        if (doc.y > doc.page.height - 100) {
          doc.addPage();
          drawHeader();
        }
        doc
          .fillColor("#27272A")
          .font("Helvetica")
          .fontSize(10.5)
          .text(`•  ${pt}`, {
            indent: 10,
            lineGap: 4,
          });
        doc.moveDown(0.25);
      });

      if (section.callout) {
        if (doc.y > doc.page.height - 110) {
          doc.addPage();
          drawHeader();
        }
        const boxY = doc.y + 4;
        doc.save();
        doc
          .roundedRect(48, boxY, doc.page.width - 96, 46, 6)
          .fillAndStroke("#FDF9E8", "#D4AF37");
        doc
          .fillColor("#6E4F14")
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .text("EXAM TIP / FORMULA KEY:", 60, boxY + 9);
        doc
          .fillColor("#171512")
          .font("Helvetica")
          .fontSize(9.5)
          .text(section.callout, 60, boxY + 23, { width: doc.page.width - 120 });
        doc.restore();
        doc.y = boxY + 56;
      }

      doc.moveDown(0.6);
    });

    // Ensure at least 2 pages so page navigation & scrolling are genuinely testable
    if (doc.bufferedPageRange().count < 2) {
      doc.addPage();
      drawHeader();
      doc
        .fillColor("#171512")
        .font("Helvetica-Bold")
        .fontSize(14)
        .text(`Quick Self-Check Summary — ${chapterTitle}`);
      doc.moveDown(0.5);
      doc
        .fillColor("#27272A")
        .font("Helvetica")
        .fontSize(10.5)
        .text(
          "1. Revise every highlighted formula and definition twice before attempting the chapter MCQ mock test.\n\n" +
            "2. Practice writing structured step-by-step answers for 3-mark and 5-mark board questions.\n\n" +
            "3. Verify units, labelled diagrams, and NCERT/Board keywords in every long answer.",
          { lineGap: 4 }
        );
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor("#71717A")
        .font("Helvetica")
        .fontSize(8.5)
        .text(
          `StudyNotes (https://studynotes.space)  |  Protected Academic Material  |  Page ${i + 1} of ${range.count}`,
          48,
          doc.page.height - 34,
          { align: "center", width: doc.page.width - 96 }
        );
    }

    const pageCount = range.count;
    doc.end();

    stream.on("finish", () => {
      const stats = fs.statSync(targetPath);
      resolve({
        fileName,
        fileSizeBytes: stats.size,
        pageCount,
      });
    });
    stream.on("error", reject);
  });
}
