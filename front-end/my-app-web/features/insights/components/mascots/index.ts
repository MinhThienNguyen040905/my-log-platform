import type { ComponentType } from 'react';
import type { MascotExpression, MascotId } from '../../utils/mascots';
import { CoffeeCup } from './coffee-cup';
import { GameConsole } from './game-console';
import { OrangeCat } from './orange-cat';
import { Sprout } from './sprout';

type MascotProps = { mood?: MascotExpression; interactive?: boolean; label?: string; className?: string; size?: number | string };

/** The animated SVG mascot for each profile value. */
export const MASCOT_COMPONENTS: Record<MascotId, ComponentType<MascotProps>> = {
  sprout: Sprout,
  cat: OrangeCat,
  coffee: CoffeeCup,
  console: GameConsole,
};
