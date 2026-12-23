export function downloadGameFiles() {
  const link = document.createElement("a");
  link.href = "https://github.com/armanijack598-spec/Nightfall/archive/refs/heads/main.zip";
  link.download = "nightfall-the-last-circuit.zip";
  document.body.appendChild(link);
  link.click();
  link.remove();
}