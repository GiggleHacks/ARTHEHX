// The document title is shared state: the chat marks a running turn, the approval
// alert marks waiting approvals and the finding alert marks serious findings. All
// of them recompose one title through here so none restores over the others.
let baseTitle = "";
let running = false;
let approvals = 0;
let severe = 0;

function base(): string {
  if (!baseTitle && typeof document !== "undefined") baseTitle = document.title;
  return baseTitle;
}

function render() {
  if (typeof document === "undefined") return;
  const name = base() || document.title;
  let prefix = "";
  if (approvals > 0) prefix = `(${approvals}) `;
  else if (severe > 0) prefix = `(!${severe}) `;
  else if (running) prefix = "(running) ";
  document.title = prefix + name;
}

export function setTitleRunning(on: boolean) {
  running = on;
  render();
}

export function setTitleApprovals(count: number) {
  approvals = count;
  render();
}

/** Sets the marker to the count of serious findings seen since this tab opened. */
export function setTitleSevere(count: number) {
  severe = count;
  render();
}
