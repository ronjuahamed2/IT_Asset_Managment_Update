/**
 * Reliable iframe-based HTML printing utility matching the verified AssetQRModal engine.
 * Reuses a persistent same-origin hidden iframe (without visibility:hidden or srcDoc)
 * and injects an onload print hook plus synchronous fallback when ready.
 */
export function printHtmlDocument(htmlContent: string) {
  if (typeof document === "undefined") return;

  let iframe = document.getElementById("mainetti-print-iframe") as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "mainetti-print-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
  }

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument || win?.document;
  if (!doc || !win) {
    window.print();
    return;
  }

  // Inject self-contained onload print script if not already present (matches AssetQRModal)
  const hasPrintScript = htmlContent.includes("window.print()");
  const printableHtml = hasPrintScript
    ? htmlContent
    : htmlContent.replace(
        /<\/body>/i,
        `<script>
          window.onload = function() {
            setTimeout(function() {
              try { window.focus(); window.print(); } catch (e) {}
            }, 150);
          };
        </script></body>`
      );

  doc.open();
  doc.write(printableHtml);
  doc.close();

  // Synchronous fallback when there are no external/pending images to decode
  const imgs = Array.from(doc.images || []);
  const hasPendingImages = imgs.some((img) => !img.complete);
  if (!hasPendingImages) {
    try {
      win.focus();
      win.print();
    } catch {
      // Handled by onload script inside iframe
    }
  }
}
