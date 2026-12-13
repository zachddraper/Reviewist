/** Stands in for the overlay until build step 3 adds the real one. */
export function overlayPlaceholder(): string {
  return `(function () {
  if (window.__reviewist) return;
  window.__reviewist = { placeholder: true };
  console.info("Reviewist is connected. The button arrives with the overlay.");
})();
`;
}
