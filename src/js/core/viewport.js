// Канвас игры и его размеры. Единственное место, где читается размер окна.

export const canvas = document.getElementById('game');
export const ctx = canvas.getContext('2d');

export let W = 0;
export let H = 0;

export function resize() {
    W = canvas.width = innerWidth;
    H = canvas.height = innerHeight;
}

addEventListener('resize', resize);
resize();
