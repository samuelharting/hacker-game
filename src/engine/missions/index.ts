// Registry of investigation missions, in unlock order.
import type { Investigation } from './types';
import { arcadeKingpin } from './arcadeKingpin';
import { moonDaddy } from './moonDaddy';
import { deadAir } from './deadAir';

export const INVESTIGATIONS: Investigation[] = [arcadeKingpin, moonDaddy, deadAir];
