/** Registers <arthehx-working>. Import for its side effect. Safe during server rendering. */
export interface ArtHEHxWorkingElement extends HTMLElement {
  /** Freezes at one moment, 0..12 seconds. For previews and tests. */
  seek(seconds: number): void;
}

declare global {
  interface HTMLElementTagNameMap {
    "arthehx-working": ArtHEHxWorkingElement;
  }
}
