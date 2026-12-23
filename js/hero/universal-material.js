/* =========================================
   PHATARIAN — hero/universal-material.js

   UNIVERSAL TEXTURE + SHARED PBR MATERIAL cho sub-model.

   Texture (asset/textures/, tải MỘT lần, dùng chung):
     baseColor  software_logo_master_BC.webp    RGB Base Color · A Alpha
     orm        software_logo_master_ORM.webp   R AO · G Roughness · B Metallic
     emissive   dùng chung software_logo_master_BC.webp (RGB)

   Material: một MeshStandardMaterial dùng chung (thêm tối đa
   một bản khác `side` khi cấu hình "auto" và GLB trộn lẫn mặt
   đơn / mặt đôi). Ba texture được tái sử dụng — ORM là MỘT
   texture gắn vào aoMap + roughnessMap + metalnessMap, đúng
   quy ước glTF (R/G/B), nên chỉ tốn bộ nhớ cho một ảnh.

   apply(model) khi import GLB:
     • thay material của từng mesh bằng material dùng chung;
     • KHÔNG đụng geometry, UV, hierarchy, transform;
     • mesh thiếu UV giữ material gốc (không thể lên texture);
     • giải phóng material + texture gốc của GLB không còn dùng.

   Three.js được truyền vào (THREE) → kiểm thử bằng Node
   với bản giả.
========================================= */

import { loadFirstAvailable } from "./load-first.js";

export const UNIVERSAL_FLAG = "universalSubModel";

/* Material do hệ thống này tạo? */

export const isUniversal = material =>
  material?.userData?.[UNIVERSAL_FLAG] === true;

/* Vật liệu có cần xử lý alpha (cutout / blend) không? */

export const usesAlpha = material =>
  Boolean(material && (material.alphaTest > 0 || material.transparent));


/* ---------------------------------------
   Gom texture / material
--------------------------------------- */

function texturesOf(material) {

  const found = new Set();

  if (!material) return found;

  for (const value of Object.values(material)) {

    if (value?.isTexture) found.add(value);
  }

  return found;
}


export class UniversalMaterial {

  /*
    THREE        namespace Three.js (three/webgpu)
    urls         { baseColor, orm, emissive } — mỗi mục là URL hoặc mảng URL
    config       SUBMODEL_MATERIAL (config.js)
    maxAnisotropy  giới hạn của GPU
  */
  constructor({ THREE, urls, config, maxAnisotropy = 1 }) {

    this.THREE = THREE;

    this.urls = urls;

    this.config = config;

    this.maxAnisotropy = Math.max(1, maxAnisotropy);

    /* Cường độ Emissive hiện tại (đổi bằng setEmissiveIntensity). */

    this.emissiveIntensity = Number.isFinite(config.emissiveIntensity)
      ? Math.max(0, config.emissiveIntensity)
      : 1;

    this.maps = { baseColor: null, orm: null, emissive: null };

    /* [{ key, ok, url | reason }] */

    this.textureReport = [];

    this.ready = false;

    this.materials = new Map();

    this.loading = null;

    /* Tổng hợp cho báo cáo. */

    this.totals = {
      models: 0,
      meshes: 0,
      noUV: 0,
      originalMaterials: 0,
      disposedMaterials: 0,
      disposedTextures: 0
    };
  }

  /* ---------------------------------------
     Texture
  --------------------------------------- */

  #configure(texture, colorSpace) {

    const { THREE } = this;

    texture.colorSpace = colorSpace;

    /*
      UV trong GLB theo quy ước glTF (gốc trên-trái): giống
      GLTFLoader, texture ngoài phải flipY = false.
    */

    texture.flipY = false;

    texture.wrapS = THREE.RepeatWrapping;

    texture.wrapT = THREE.RepeatWrapping;

    texture.generateMipmaps = true;

    texture.minFilter = THREE.LinearMipmapLinearFilter;

    texture.magFilter = THREE.LinearFilter;

    texture.anisotropy = Math.min(
      this.maxAnisotropy,
      Math.max(1, this.config.anisotropy ?? 1)
    );

    texture.needsUpdate = true;

    return texture;
  }

  /*
    Tải cả ba texture song song, mỗi texture thử lần lượt các URL.
    Không bao giờ ném lỗi — kết quả nằm trong textureReport:
      baseColor lỗi  → ready = false, sub-model giữ material gốc;
      orm / emissive lỗi → vẫn dùng được (giá trị mặc định thay thế).
  */
  load() {

    if (this.loading) return this.loading;

    const { THREE } = this;

    const spec = [

      ["baseColor", THREE.SRGBColorSpace],

      /* ORM là dữ liệu tuyến tính, không phải màu. */

      ["orm", THREE.NoColorSpace]
    ];

    this.loading = Promise.all(

      spec.map(async ([key, colorSpace]) => {

        try {

          const { texture, url } = await loadFirstAvailable(

            this.urls[key],

            {
              label: `${key} texture`,

              createLoader: () => new THREE.TextureLoader()
            }
          );

          this.maps[key] = this.#configure(texture, colorSpace);

          this.textureReport.push({ key, ok: true, url });

        } catch (error) {

          this.textureReport.push({
            key,
            ok: false,
            reason: error?.message || String(error)
          });
        }
      })

    ).then(() => {

      /* Emissive dùng chung texture Base Color: không tải lại,
         không tốn thêm bộ nhớ GPU. */
      this.maps.emissive = this.maps.baseColor;

      const base = this.textureReport.find(r => r.key === "baseColor");

      if (base) this.textureReport.push({ ...base, key: "emissive" });

      this.ready = Boolean(this.maps.baseColor);

      return this;
    });

    return this.loading;
  }

  /* ---------------------------------------
     Material dùng chung
  --------------------------------------- */

  #sideFor(original) {

    const { THREE, config } = this;

    if (config.side === "double") return THREE.DoubleSide;

    if (config.side === "front") return THREE.FrontSide;

    /* "auto": theo GLB gốc. */

    const list = Array.isArray(original) ? original : [original];

    return list.some(m => m?.side === THREE.DoubleSide)
      ? THREE.DoubleSide
      : THREE.FrontSide;
  }

  #create(side) {

    const { THREE, config, maps } = this;

    const params = {

      name: "SubModel_Universal",

      color: 0xffffff,

      map: maps.baseColor,

      side
    };

    /* ORM: MỘT texture cho AO (R), Roughness (G), Metallic (B). */

    if (maps.orm) {

      params.aoMap = maps.orm;

      params.aoMapIntensity = config.aoIntensity ?? 1;

      params.roughnessMap = maps.orm;

      params.roughness = config.roughness ?? 1;

      params.metalnessMap = maps.orm;

      params.metalness = config.metalness ?? 1;

    } else {

      params.roughness = config.fallbackRoughness ?? 0.5;

      params.metalness = config.fallbackMetalness ?? 0;
    }

    if (maps.emissive) {

      params.emissiveMap = maps.emissive;

      params.emissive = 0xffffff;

      params.emissiveIntensity = this.emissiveIntensity;
    }

    /* Alpha của Base Color. */

    if (config.alphaMode === "cutout") {

      params.alphaTest = config.alphaCutoff ?? 0.5;

    } else if (config.alphaMode === "blend") {

      params.transparent = true;

      params.depthWrite = false;
    }

    const material = new THREE.MeshStandardMaterial(params);

    material.userData[UNIVERSAL_FLAG] = true;

    return material;
  }

  /* Material dùng chung cho `original` (tạo khi cần, rồi tái sử dụng). */

  resolve(original) {

    if (!this.ready) return null;

    const side = this.#sideFor(original);

    let material = this.materials.get(side);

    if (!material) {

      material = this.#create(side);

      this.materials.set(side, material);
    }

    return material;
  }

  /*
    Đổi cường độ Emissive của MỌI material dùng chung (kể cả bản tạo
    về sau). Trả về true nếu giá trị thực sự thay đổi.
  */
  setEmissiveIntensity(value) {

    const next = Number.isFinite(value) ? Math.max(0, value) : 1;

    if (next === this.emissiveIntensity) return false;

    this.emissiveIntensity = next;

    for (const material of this.materials.values()) {

      if (!material.emissiveMap) continue;

      material.emissiveIntensity = next;

      /* Truyền thay đổi sang vật liệu node của WebGPU. */

      material.needsUpdate = true;
    }

    return true;
  }

  /* ---------------------------------------
     Gán vào model vừa import
  --------------------------------------- */

  /*
    Trả về { meshes, noUV, originals, disposedMaterials,
    disposedTextures }. Không làm gì nếu chưa ready.
  */
  apply(model) {

    const stats = {
      meshes: 0,
      noUV: 0,
      originals: 0,
      disposedMaterials: 0,
      disposedTextures: 0
    };

    if (!this.ready) return stats;

    const replaced = new Set();

    const kept = new Set();

    const targets = [];

    model.traverse(child => {

      if (!child.isMesh || !child.material) return;

      const list = Array.isArray(child.material)
        ? child.material
        : [child.material];

      /* Không có UV thì texture không có nghĩa → giữ nguyên. */

      if (!child.geometry?.attributes?.uv) {

        stats.noUV++;

        for (const m of list) kept.add(m);

        return;
      }

      for (const m of list) replaced.add(m);

      targets.push(child);
    });

    for (const mesh of targets) {

      const shared = this.resolve(mesh.material);

      /* Chỉ đổi tham chiếu material: geometry / UV / hierarchy /
         transform nguyên vẹn. */

      mesh.material = shared;

      stats.meshes++;
    }

    stats.originals = replaced.size;

    /* Giải phóng material + texture gốc không còn mesh nào dùng. */

    const keptTextures = new Set();

    for (const m of kept) {

      for (const t of texturesOf(m)) keptTextures.add(t);
    }

    const sharedTextures = new Set(Object.values(this.maps));

    const disposedTextures = new Set();

    for (const material of replaced) {

      if (kept.has(material) || isUniversal(material)) continue;

      for (const texture of texturesOf(material)) {

        if (
          keptTextures.has(texture) ||
          sharedTextures.has(texture) ||
          disposedTextures.has(texture)
        ) continue;

        texture.dispose?.();

        disposedTextures.add(texture);
      }

      material.dispose?.();

      stats.disposedMaterials++;
    }

    stats.disposedTextures = disposedTextures.size;

    this.totals.models++;

    this.totals.meshes += stats.meshes;

    this.totals.noUV += stats.noUV;

    this.totals.originalMaterials += stats.originals;

    this.totals.disposedMaterials += stats.disposedMaterials;

    this.totals.disposedTextures += stats.disposedTextures;

    return stats;
  }

  /* ---------------------------------------
     Báo cáo console
  --------------------------------------- */

  report() {

    const lines = [];

    for (const item of this.textureReport) {

      lines.push(
        item.ok
          ? {
              level: "log",
              text:
                `[SubModels] ${item.key} texture: ✅ loaded (${item.url})`
            }
          : {
              level: "warn",
              text:
                `[SubModels] ${item.key} texture: ❌ failed — ${item.reason}`
            }
      );
    }

    const t = this.totals;

    if (!this.ready) {

      lines.push({
        level: "warn",
        text:
          "[SubModels] Universal material OFF — base color texture " +
          "unavailable; sub-models keep their original GLB materials."
      });

    } else {

      const instances = this.materials.size;

      lines.push({
        level: "log",
        text:
          `[SubModels] Universal material: ${t.meshes} meshes in ` +
          `${t.models} sub-models → ${instances} shared material` +
          `${instances === 1 ? "" : "s"} (was ${t.originalMaterials}), ` +
          `${Object.values(this.maps).filter(Boolean).length} shared ` +
          `textures; freed ${t.disposedMaterials} materials / ` +
          `${t.disposedTextures} textures` +
          (t.noUV ? `; ${t.noUV} mesh(es) without UV kept original` : "")
      });
    }

    return lines;
  }

  dispose() {

    for (const material of this.materials.values()) material.dispose?.();

    for (const texture of Object.values(this.maps)) texture?.dispose?.();

    this.materials.clear();

    this.maps = { baseColor: null, orm: null, emissive: null };

    this.ready = false;
  }
}
