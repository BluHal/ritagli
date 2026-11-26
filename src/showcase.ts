import { newProject, templates } from './project';
import type { Template } from './project';
import earthrise from './showcase/as11-44-6551.jpg';

export const featuredTemplates = ['paper', 'portrait'].map(id => templates.find(item => item.id === id)!);
const sources = Object.values(import.meta.glob<string>('./showcase/*.jpg', { eager: true, import: 'default' }));
const images = new Map<string, HTMLImageElement>();
let loading: Promise<void> | undefined;

export function loadShowcase() {
  loading ??= Promise.all(sources.map(async url => {
    const image = new Image();
    image.src = url;
    await image.decode();
    images.set(url, image);
  })).then(() => {}).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function example(template: Template) {
  const { composition } = newProject(template);
  const sequence = template.id === 'portrait' ? [earthrise, ...sources.filter(source => source !== earthrise)] : sources;
  let index = 0;
  for (const layer of composition.layers) {
    if (layer.kind === 'frame') layer.photoId = sequence[index++ % sequence.length];
  }
  return { composition, images };
}
