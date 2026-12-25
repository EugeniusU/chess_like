/**
 * @chesslike/engine — pure TypeScript engine for chess-like games.
 *
 * Compile a variant, create a game, ask for legal moves, play them. Nothing here touches the DOM
 * or Node, and nothing mutates a position in place.
 */
export * from './schema';
export * from './cells';
export * from './compile';
export * from './lint';
export * from './types';
export * from './state';
export * from './attack';
export * from './moves';
export * from './apply';
export * from './outcome';
export * from './notation';
export * from './fen';
export * from './game';
export * from './view';
export * from './perft';
export * from './invariants';
export * from './cards';
export * from './diff';
export * from './validate';
export * from './blocks';
