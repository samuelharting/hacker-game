// Registry of investigation missions, in unlock order.
import type { Investigation } from './types';
import { arcadeKingpin } from './arcadeKingpin';
import { moonDaddy } from './moonDaddy';
import { deadAir } from './deadAir';
import { whoSetYouUp } from './whoSetYouUp';
import { blueGym } from './blueGym';
import { festivalGlitch } from './festivalGlitch';

export const INVESTIGATIONS: Investigation[] = [arcadeKingpin, moonDaddy, deadAir, festivalGlitch, whoSetYouUp, blueGym];
