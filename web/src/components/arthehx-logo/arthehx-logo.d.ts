export interface ArtHEHxLogoElement extends HTMLElement {
  /** True once the resting frame is on screen. */
  done: boolean;
  /** Plays from the start. Resolves when the resting frame is on screen. */
  play(): Promise<void>;
  /** Jumps straight to the resting frame. */
  finish(): void;
  /** Shows one moment of the animation, 0..1. */
  seek(progress: number): void;
}

declare global {
  interface HTMLElementTagNameMap {
    "arthehx-logo": ArtHEHxLogoElement;
  }
}
