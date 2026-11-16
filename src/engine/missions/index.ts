// Registry of investigation missions, in unlock order.
import type { Investigation } from './types';
import { arcadeKingpin } from './arcadeKingpin';
import { moonDaddy } from './moonDaddy';
import { deadAir } from './deadAir';
import { whoSetYouUp } from './whoSetYouUp';
import { blueGym } from './blueGym';

export const INVESTIGATIONS: Investigation[] = [arcadeKingpin, moonDaddy, deadAir, whoSetYouUp, blueGym];
