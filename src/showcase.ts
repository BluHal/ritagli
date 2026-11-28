import { newProject, templates } from './project';
import type { Template } from './project';
import descent from './showcase/as11-40-5868.jpg';
import flag from './showcase/as11-40-5874.jpg';
import boot from './showcase/as11-40-5880.jpg';
import spacesuit from './showcase/as11-40-5903.jpg';
import fieldwork from './showcase/as11-40-5948.jpg';
import earthrise from './showcase/as11-44-6551.jpg';

export const featuredTemplates = ['paper', 'portrait'].map(id => templates.find(item => item.id === id)!);
const sources = Object.values(import.meta.glob<string>('./showcase/*.jpg', { eager: true, import: 'default' }));
const sequences: Record<string, string[]> = {
  portrait: [earthrise, ...sources.filter(source => source !== earthrise)],
  wide: [earthrise, fieldwork, spacesuit, descent, flag, spacesuit, boot],
  'torn-postcards': [fieldwork, earthrise, descent, boot, spacesuit, flag],
};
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
  const sequence = sequences[template.id] ?? sources;
  let index = 0;
  for (const layer of composition.layers) {
    if (layer.kind === 'frame') layer.photoId = sequence[index++ % sequence.length];
  }
  return { composition, images };
}
