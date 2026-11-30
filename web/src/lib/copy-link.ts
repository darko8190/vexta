/**
 * Copies a link as a word that hides it: pasted into an e-mail, a document or a chat that keeps
 * formatting, it reads « Formulaire d'inspection » and opens the address; pasted where only text
 * goes, it is the address itself, so it still works.
 *
 * Falls back to the bare address when the browser cannot put formatted text on the clipboard.
 */
export async function copyLink(url: string, text: string) {
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = `<a href="${escape(url)}">${escape(text)}</a>`;

  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([url], { type: "text/plain" }),
        }),
      ]);
      return;
    } catch {
      // Formatted copy refused: the plain address below.
    }
  }
  await navigator.clipboard.writeText(url);
}
