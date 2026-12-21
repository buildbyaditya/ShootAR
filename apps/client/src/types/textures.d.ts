declare module 'textures' {
  interface TextureGenerator {
    size(n: number): TextureGenerator;
    strokeWidth(n: number): TextureGenerator;
    stroke(color: string): TextureGenerator;
    fill(color: string): TextureGenerator;
    background(color: string): TextureGenerator;
    orientation(...dirs: string[]): TextureGenerator;
    lighter(scale?: number): TextureGenerator;
    thicker(scale?: number): TextureGenerator;
    heavier(scale?: number): TextureGenerator;
    d(shape: string): TextureGenerator;
    id(name?: string): string | TextureGenerator;
    url(): string;
  }

  const textures: {
    lines(): TextureGenerator;
    circles(): TextureGenerator;
    paths(): TextureGenerator;
  };

  export default textures;
}
