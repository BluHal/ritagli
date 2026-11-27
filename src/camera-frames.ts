interface CameraFrame {
  id: string;
  name: string;
  width: number;
  height: number;
  // Aperture vertices, normalized to the full artwork.
  aperture: readonly (readonly [number, number])[];
  screenRotation?: number;
}

export const cameraFrames: readonly CameraFrame[] = [
  { id: 'leica-m10', name: 'Leica M10', width: 1536, height: 888,
    aperture: [[0.726562, 0.904279], [0.255859, 0.904279], [0.255859, 0.333333], [0.726562, 0.333333]] },
  { id: 'fujifilm-x100v', name: 'Fujifilm X100V', width: 1508, height: 852,
    aperture: [[0.621353, 0.90493], [0.109416, 0.90493], [0.109416, 0.325117], [0.621353, 0.325117]] },
  { id: 'sony-dsc-w55', name: 'Sony Cyber-shot DSC-W55', width: 1470, height: 979,
    aperture: [[0.648299, 0.879469], [0.078912, 0.88049], [0.077551, 0.771195], [0.077551, 0.244127], [0.647619, 0.244127]] },
  { id: 'sony-dsc-w55-hot-pink', name: 'Sony Cyber-shot Hot Pink', width: 1465, height: 978,
    aperture: [[0.648464, 0.873211], [0.647099, 0.875256], [0.078498, 0.874233], [0.077133, 0.871166], [0.077133, 0.239264], [0.078498, 0.237219], [0.647099, 0.236196], [0.648464, 0.238241]] },
  { id: 'canon-ixus-70', name: 'Canon Digital IXUS 70', width: 1522, height: 976,
    aperture: [[0.664915, 0.921107], [0.663601, 0.923156], [0.088699, 0.923156], [0.087385, 0.921107], [0.087385, 0.276639], [0.664258, 0.275615]] },
  { id: 'leica-m10-walnut', name: 'Leica M10 on walnut', width: 1122, height: 1402,
    aperture: [[0.745989, 0.626961], [0.737968, 0.629101], [0.558824, 0.647646], [0.323529, 0.669757], [0.285205, 0.440086], [0.284314, 0.422254], [0.442959, 0.404422], [0.704991, 0.378031]], screenRotation: -0.12905 },
  { id: 'sony-dsc-w55-coffee', name: 'Sony Cyber-shot Coffee Table', width: 1122, height: 1402,
    aperture: [[0.685383, 0.626961], [0.176471, 0.677603], [0.129234, 0.39729], [0.627451, 0.343081], [0.639037, 0.343081], [0.682709, 0.601284]], screenRotation: -0.132552 },
];

export function cameraFrame(id?: string) {
  return cameraFrames.find(frame => frame.id === id);
}
