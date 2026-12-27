import { WebGLRenderer, type WebGLRendererParameters } from 'three';
import { GRAPHICS } from './profile';

type Wish = Pick<WebGLRendererParameters, 'antialias' | 'powerPreference'>;

const BEST: Wish = { antialias: GRAPHICS.antialias, powerPreference: 'high-performance' };
/** What any video card can give. */
const SAFE: Wish = { antialias: false, powerPreference: 'default' };

function open(canvas: HTMLCanvasElement, wish: Wish): WebGLRenderer {
  const r = new WebGLRenderer({ canvas, ...wish });
  if (!r.getContext().isContextLost()) return r;
  r.dispose();
  throw new Error('El contexto WebGL nació perdido');
}

/**
 * Turns the lights on. The first try can fail for a moment, for example while
 * the phone frees the memory of the last page, so there is a second one that
 * asks for less, on a new canvas: a used one keeps its old context for ever.
 */
export async function openRenderer(canvas: HTMLCanvasElement): Promise<WebGLRenderer> {
  try {
    return open(canvas, BEST);
  } catch (e) {
    console.warn('WebGL no arrancó, va de nuevo con lo básico', e);
  }
  await new Promise((r) => setTimeout(r, 350));
  const other = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(other);
  return open(other, SAFE);
}
