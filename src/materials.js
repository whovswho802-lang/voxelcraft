// -----------------------------------------------------------------------------
// Shared rendering materials. The atlas is sampled with nearest filtering and
// a tiny shader patch lets greedy-merged quads repeat their tile.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import {
  ATLAS_COLS, createAtlas, createCrackTextures,
} from './textures.js';

function patchAtlasTiling(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlasSize = { value: 1 / ATLAS_COLS };
    shader.vertexShader =
      'attribute vec2 aTileOrigin;\nvarying vec2 vTileOrigin;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\n\tvTileOrigin = aTileOrigin;',
    );
    shader.fragmentShader =
      'varying vec2 vTileOrigin;\nuniform float uAtlasSize;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 tileUV = vTileOrigin + fract(vMapUv) * uAtlasSize;
        vec4 sampledDiffuseColor = texture2D(map, tileUV);
        diffuseColor *= sampledDiffuseColor;
      #endif`,
    );
  };
  material.customProgramCacheKey = () => 'voxel-atlas-tiling';
}

export function createWorldMaterials() {
  const atlas = createAtlas();
  const map = atlas.texture;

  const opaque = new THREE.MeshBasicMaterial({
    map,
    vertexColors: true,
    fog: true,
  });

  const cutout = new THREE.MeshBasicMaterial({
    map,
    vertexColors: true,
    fog: true,
    alphaTest: 0.5,
    transparent: false,
    side: THREE.DoubleSide,
  });

  const water = new THREE.MeshBasicMaterial({
    map,
    vertexColors: true,
    fog: true,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  patchAtlasTiling(opaque);
  patchAtlasTiling(cutout);
  patchAtlasTiling(water);

  const crackCanvases = createCrackTextures();
  const crackTextures = crackCanvases.map((canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });

  const crackMaterials = crackTextures.map((texture) => new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    opacity: 0.9,
    side: THREE.FrontSide,
  }));

  const selectionMaterial = new THREE.LineBasicMaterial({
    color: 0x101010,
    transparent: true,
    opacity: 0.65,
    depthTest: true,
  });

  return { atlas, opaque, cutout, water, crackMaterials, selectionMaterial };
}
