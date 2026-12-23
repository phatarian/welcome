/* =========================================
   PHATARIAN — hero/model-utils.js
   Tiện ích model của Hero:
   • splitSubModels  tách software_logo.glb thành sub-model
   • fitModel        căn giữa + chuẩn hóa scale model
   • getLogoRadius   bán kính xoay ổn định của logo
   • registerModelMeshes  vật liệu / bóng / metadata mesh
========================================= */

import * as THREE from "three/webgpu";

import {
  LOGO,
  LOOK,
  SHADOW
} from "./config.js";


/* =========================================
   05. SPLIT SATELLITE GLB
========================================= */

/* Tách software_logo.glb thành từng sub-model: mỗi object cấp cao
   nhất là một sub-model (object con đi theo cha). Empty gốc bọc
   toàn bộ được bỏ qua. Thứ tự: theo tên (số tự nhiên). */
export function splitSubModels({ scene, parser }) {

  const hasMesh = node => {
    let found = false;
    node.traverse(child => { found ||= Boolean(child.isMesh); });
    return found;
  };

  /* Empty thật: không phải mesh, kể cả Group do mesh nhiều material. */
  const isEmpty = node =>
    !node.isMesh &&
    parser?.associations?.get(node)?.meshes === undefined;

  scene.updateMatrixWorld(true);

  let nodes = scene.children.filter(hasMesh);

  while (nodes.length === 1 && isEmpty(nodes[0])) {
    nodes = nodes[0].children.filter(hasMesh);
  }

  const nameOf = node => node.userData?.name || node.name || "";

  return [...nodes]
    .sort((a, b) =>
      nameOf(a).localeCompare(nameOf(b), "en", { numeric: true }))
    .map((node, index) => {
      /* attach giữ nguyên transform thế giới (kể cả của Empty gốc). */
      const holder = new THREE.Group();
      holder.attach(node);
      return { name: nameOf(node) || `SubModel_${index + 1}`, scene: holder };
    });
}



/* =========================================
   06. MODEL NORMALIZATION

   Không sửa trực tiếp vertices,
   normals hoặc tangents từ Blender.
========================================= */

export function fitModel(model, targetSize) {

  model.updateMatrixWorld(true);

  const bounds =
    new THREE.Box3().setFromObject(model, true);

  const size =
    bounds.getSize(new THREE.Vector3());

  const largest = Math.max(
    size.x,
    size.y,
    size.z
  );

  if (
    bounds.isEmpty() ||
    !Number.isFinite(largest) ||
    largest <= 0
  ) {
    throw new Error("Empty 3D model");
  }

        const boundsCenter =
    bounds.getCenter(new THREE.Vector3());

  const center = new THREE.Group();

  center.position.copy(boundsCenter).negate();

  center.add(model);

  const pivot = new THREE.Group();

  pivot.add(center);

        pivot.scale.setScalar(
    targetSize / largest
  );

  /*
    Phép biến đổi căn giữa + scale.
    Được áp dụng lại lên lighting rig
    để đèn và logo cùng hệ tọa độ.
  */

  pivot.userData.fit = {

    center: boundsCenter.clone(),

    scale: targetSize / largest

  };

  pivot.updateMatrixWorld(true);

  return pivot;
}



/* =========================================
   07. STABLE ROTATION BOUNDS

   Tính bán kính thực của logo quanh pivot.

   Không dùng bounding box toàn bộ orbit.

   Chỉ tính một lần khi load model.
   Dành cho logo dạng rigid/static mesh.
========================================= */

export function getLogoRadius(root) {

  root.updateMatrixWorld(true);

  const vertex = new THREE.Vector3();

  const origin = new THREE.Vector3();

  root.getWorldPosition(origin);

  let maximumRadiusSquared = 0;

  root.traverse(child => {

    if (!child.isMesh) return;

    const geometry = child.geometry;

    const position = geometry?.attributes?.position;

    if (!position) return;

    /*
      Instance hoặc skinned mesh:
      sử dụng bounding box dự phòng.
    */

    if (
      child.isInstancedMesh ||
      child.isSkinnedMesh
    ) {

      const box =
        new THREE.Box3().setFromObject(child);

      if (!box.isEmpty()) {

        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {

              vertex
                .set(x, y, z)
                .sub(origin);

              maximumRadiusSquared = Math.max(
                maximumRadiusSquared,
                vertex.lengthSq()
              );

            }
          }
        }
      }

      return;
    }

    for (let i = 0; i < position.count; i++) {

      vertex
        .fromBufferAttribute(position, i)
        .applyMatrix4(child.matrixWorld)
        .sub(origin);

      maximumRadiusSquared = Math.max(
        maximumRadiusSquared,
        vertex.lengthSq()
      );
    }
  });

  const radius = Math.sqrt(maximumRadiusSquared);

  if (!Number.isFinite(radius) || radius <= 0) {
    return LOGO.size * 0.8;
  }

  return radius;
}



/* =========================================
   12. REGISTER MODEL MESHES

   Self-shadow trên toàn bộ logo chính.
========================================= */

export function registerModelMeshes(
  model,
  isMainLogo = false
) {

  const meshes = [];

  const processedMaterials = new Set();

  model.traverse(child => {

    /*
      Không sử dụng đèn được nhúng
      bên trong GLB model.
    */

    if (child.isLight) {
      child.visible = false;
      return;
    }

    if (!child.isMesh) return;

    /*
      Yêu cầu self-shadow cho từng mảnh
      của logo chính.
    */

    if (isMainLogo) {

      child.castShadow = true;

      child.receiveShadow = true;

    } else {

      child.castShadow =
        SHADOW.satelliteCastShadow;

      child.receiveShadow =
        SHADOW.satelliteReceiveShadow;

    }

    if (!child.material) return;

    const materials =
      Array.isArray(child.material)
        ? child.material
        : [child.material];

    for (const material of materials) {

      if (
        !material ||
        processedMaterials.has(material)
      ) continue;

      processedMaterials.add(material);

      if (
        material.isMeshStandardMaterial ||
        material.isMeshPhysicalMaterial
      ) {

        /*
          Giữ nguyên texture color space
          do GLTFLoader thiết lập.

          Không computeVertexNormals lại.
          Không ghi đè normal map.
          Không ghi đè AO map.
        */

        material.toneMapped = true;

        /*
          Đảm bảo logo sử dụng environment
          của scene thay vì envMap riêng.
        */

        if (isMainLogo) {

          material.envMap = null;

          /*
            Không nhân thêm 0.4 ở đây.
            Environment được điều khiển
            bằng scene.environmentIntensity.
          */

          material.envMapIntensity = 1;

          /*
            Chỉ override khi chủ động bật.
          */

          if (!LOOK.preserveOriginalMaterials) {

            material.metalness =
              LOOK.overrideMetalness;

            material.roughness =
              LOOK.overrideRoughness;

          }
        }

        /*
          Material dùng chung của sub-model được dùng lại cho nhiều
          model: không đánh dấu needsUpdate lặp lại (tránh biên dịch
          lại pipeline mỗi lần một GLB được import).
        */

        if (!material.userData?.universalSubModel) {

          material.needsUpdate = true;
        }

      } else if (
        isMainLogo &&
        material.isMeshBasicMaterial
      ) {

        console.warn(
          "Unlit material detected:",
          material.name,
          "This material does not react to studio lighting."
        );

      }

      if (isMainLogo && LOOK.debug) {

        console.table({

          material: material.name,

          type: material.type,

          metalness: material.metalness,

          roughness: material.roughness,

          normalMap: Boolean(material.normalMap),

          aoMap: Boolean(material.aoMap),

          metalnessMap: Boolean(material.metalnessMap),

          roughnessMap: Boolean(material.roughnessMap),

          emissiveIntensity:
            material.emissiveIntensity,

          transparent: material.transparent

        });
      }
    }

    meshes.push({
      node: child,
      original: child.material
    });

  });

  return meshes;
}
