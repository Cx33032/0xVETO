export function attach(svg: SVGSVGElement, effects: unknown): {
  at(time: number): void;
  readonly length: number;
};
