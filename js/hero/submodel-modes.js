/* =========================================
   PHATARIAN — hero/submodel-modes.js

   Ba chế độ material mà sub-model xoay vòng:
     default    không Emissive (map dùng chung; thiếu map thì
                material trong GLB, đã tắt Emissive)
     metallic   kim loại, giữ normal map của material nguồn
     emissive   như default + Emissive:
                map dùng chung → màu lấy từ software_logo_master_BC
                material GLB   → màu Emissive có sẵn trong GLB

   Biến thể được cache theo material nguồn (mỗi chế độ tạo một lần).
========================================= */

import { isUniversal, usesAlpha } from "./universal-material.js";

const hasEmissive = material => Boolean(
  material.emissiveMap ||
  (material.emissive &&
    material.emissive.r + material.emissive.g + material.emissive.b > 0)
);

export class SubModelModes {

  constructor({ THREE, emissiveIntensity = 1 }) {

    this.THREE = THREE;

    this.emissiveIntensity = emissiveIntensity;

    this.cache = new WeakMap();

    /* Các biến thể đang phát sáng, để đổi cường độ tức thì. */

    this.glowing = new Set();
  }

  /* Material của `source` ở chế độ `mode`. */

  get(source, mode) {

    if (!source) return source;

    let variants = this.cache.get(source);

    if (!variants) this.cache.set(source, variants = {});

    variants[mode] ??=
      mode === "metallic" ? this.#metallic(source)
      : mode === "emissive" ? this.#emissive(source)
      : this.#plain(source);

    return variants[mode];
  }

  /* true nếu giá trị thực sự thay đổi. */

  setEmissiveIntensity(value) {

    if (value === this.emissiveIntensity) return false;

    this.emissiveIntensity = value;

    for (const material of this.glowing) {

      material.emissiveIntensity = value;

      material.needsUpdate = true;
    }

    return true;
  }

  #plain(source) {

    if (!hasEmissive(source)) return source;

    const material = source.clone();

    material.emissiveMap = null;

    material.emissive.setRGB(0, 0, 0);

    return material;
  }

  #emissive(source) {

    /* Material không hỗ trợ Emissive (vd. unlit) → giữ nguyên. */

    if (!source.emissive) return source;

    const material = source.clone();

    if (isUniversal(source)) {

      material.emissiveMap = source.map;

      material.emissive.setRGB(1, 1, 1);
    }

    material.emissiveIntensity = this.emissiveIntensity;

    this.glowing.add(material);

    return material;
  }

  #metallic(source) {

    /* Kính (transmission) và material cắt alpha riêng của GLB giữ
       dáng gốc, chỉ tắt Emissive. */

    if (
      source.transmission > 0 ||
      (usesAlpha(source) && !isUniversal(source))
    ) {
      return this.#plain(source);
    }

    const material = new this.THREE.MeshStandardMaterial({

      side: source.side,

      map: usesAlpha(source) ? source.map || null : null,

      alphaMap: source.alphaMap || null,

      alphaTest: source.alphaTest || 0,

      transparent: source.transparent,

      opacity: source.opacity,

      depthWrite: source.depthWrite,

      color: 0xc9c6be,

      metalness: 0.98,

      roughness: 0.23,

      normalMap: source.normalMap || null
    });

    if (source.normalScale) material.normalScale.copy(source.normalScale);

    return material;
  }
}
