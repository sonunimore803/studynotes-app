import { Jimp } from "jimp";
import PDFDocument from "pdfkit";

const MAX_PAGE_WIDTH_PX = 2000;

/**
 * Combines one or more scanned handwritten JPG/PNG images into a single crisp,
 * high-clarity multi-page PDF document matching each page's orientation & aspect ratio.
 */
export async function combineImagesToPdfBuffer({
  imageBuffers,
  title,
  className,
  subject,
  chapterNumber,
  chapterTitle,
}) {
  if (!Array.isArray(imageBuffers) || imageBuffers.length === 0) {
    throw Object.assign(new Error("Please upload at least one JPG or PNG image"), {
      statusCode: 400,
    });
  }

  const processedPages = [];

  for (let i = 0; i < imageBuffers.length; i++) {
    let img;
    try {
      img = await Jimp.read(imageBuffers[i]);
    } catch {
      throw Object.assign(
        new Error(`Uploaded image #${i + 1} is unreadable or unsupported. Use JPG or PNG.`),
        { statusCode: 400 }
      );
    }

    // Scale down excessively huge camera photos (> 2000px wide) while keeping handwriting razor-sharp
    if (img.width > MAX_PAGE_WIDTH_PX) {
      const ratio = MAX_PAGE_WIDTH_PX / img.width;
      img.resize({
        w: MAX_PAGE_WIDTH_PX,
        h: Math.max(1, Math.round(img.height * ratio)),
      });
    }

    const jpegBuffer = await img.getBuffer("image/jpeg", { quality: 90 });

    // Normalize PDF points width around 792pt (~11in) while maintaining exact aspect ratio
    const pdfWidth = 792;
    const pdfHeight = Math.max(200, Math.round((img.height / img.width) * pdfWidth));

    processedPages.push({
      jpegBuffer,
      pdfWidth,
      pdfHeight,
    });
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      info: {
        Title: title || `Class ${className} ${subject} Handwritten Notes`,
        Author: "StudyNotes Educator (studynotes.space)",
        Subject: `Class ${className} ${subject} — Ch.${chapterNumber}: ${chapterTitle}`,
      },
    });

    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => {
      resolve({
        pdfBuffer: Buffer.concat(chunks),
        pageCount: processedPages.length,
      });
    });
    doc.on("error", reject);

    for (const page of processedPages) {
      doc.addPage({
        size: [page.pdfWidth, page.pdfHeight],
        margin: 0,
      });
      doc.image(page.jpegBuffer, 0, 0, {
        width: page.pdfWidth,
        height: page.pdfHeight,
      });
    }

    doc.end();
  });
}
