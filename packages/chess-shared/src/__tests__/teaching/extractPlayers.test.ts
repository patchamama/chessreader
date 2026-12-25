import { describe, expect, it } from 'vitest';
import { extractPlayers } from '../../teaching/gameReview';

describe('extractPlayers: headings of books', () => {
  it('does not take an opening or a match for the players', () => {
    expect(extractPlayers('L. Portisch - T. Petrosian\nDefensa Caro - Kann\n1. e4')).toEqual({ white: 'L. Portisch', black: 'T. Petrosian' });
    expect(extractPlayers('Defensa Semi - Eslava\n1. d4')).toEqual({ white: null, black: null });
    expect(extractPlayers('Campeonato Mundial – Match-revancha\n1. d4')).toEqual({ white: null, black: null });
    expect(extractPlayers('Match Ucrania - Rusia\n1. d4')).toEqual({ white: null, black: null });
  });
  it('does not take the pieces of a diagram for a player', () => {
    expect(extractPlayers('Blancas: ♔h2, ♖b7, ♘f6. Negras: ♔f8\n1. ♘h7+')).toEqual({ white: null, black: null });
  });
  it('still reads names, labels and long names', () => {
    expect(extractPlayers('Paul Morphy – Duque de Brunswick\n1. e4').white).toBe('Paul Morphy');
    expect(extractPlayers('Blancas: Tal\nNegras: Botvinnik\n1. e4')).toEqual({ white: 'Tal', black: 'Botvinnik' });
  });
});
