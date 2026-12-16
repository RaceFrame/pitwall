import { createContext, useContext } from 'react';

export interface HudStyle {
  /** Hide the widget titlebar chrome for a sleek, minimal motorsport HUD. */
  frameless: boolean;
  /** Panel background opacity `0..1` (default `0.84`). */
  opacity: number;
}

const DEFAULT_HUD_STYLE: HudStyle = {
  frameless: false,
  opacity: 0.84,
};

const HudStyleContext = createContext<HudStyle>(DEFAULT_HUD_STYLE);

/** Configure frameless/opacity styling for any nested PITWALL HUD widgets. */
export const HudStyleProvider = HudStyleContext.Provider;

export function useHudStyle(): HudStyle {
  return useContext(HudStyleContext);
}
