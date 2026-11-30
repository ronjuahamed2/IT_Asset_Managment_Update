import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const pdfPath = path.join(
      process.cwd(),
      "public",
      "guides",
      "Mainetti-Windows-Server-IIS-Tutorial.pdf"
    );

    if (!fs.existsSync(pdfPath)) {
      return NextResponse.json(
        { error: "Deployment guide PDF not found." },
        { status: 404 }
      );
    }

    const pdfBuffer = fs.readFileSync(pdfPath);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="Mainetti-Windows-Server-IIS-Tutorial.pdf"',
        "Content-Length": String(pdfBuffer.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Failed to serve IIS tutorial PDF:", error);
    return NextResponse.json(
      { error: "Failed to read deployment guide PDF." },
      { status: 500 }
    );
  }
}
